/** What a glider flight adds to a session: winch, variometer, thermals, exercises. */
import { Vector3 } from "three";
import type { AircraftState, ControlInputs, WindField } from "../core/types";
import type { FlightModel } from "../physics/flight-model";
import { SIGNAL_TIME, type Winch } from "../physics/glider/winch";
import { createThermals, tilt, type Thermal } from "../physics/thermals";
import type { CloudAnchor } from "../world/clouds-anchors";
import { CLOUD_BASE } from "../world/clouds-field";
import { breakDecision, cableBreakCard, climbCard, type BreakData } from "./glider-cards";
import { seededRandom } from "./random";
import type { Report } from "./reports";
import { headingDifference, pointOnRunway, runwayCoordinates } from "./runway";
import type { ScenarioSetup } from "./scenarios";
import type { LandingReport } from "./scoring";
import { Variometer } from "./variometer";

/** Feet above the field that complete the thermal exercise. */
export const THERMAL_GOAL = 3500;

export interface GliderView {
    scenario: string;
    winch: Winch["status"];
    /** Seconds since the winch status last changed. */
    winchTime: number;
    automaticRelease: boolean;
    /** Seconds of the start signal still to run. */
    countdown: number;
    vario: number;
    /** The circling glider should roll level now to move towards the stronger side. */
    shift: boolean;
    goal: number;
}

export function thermalsFor(setup: ScenarioSetup): Thermal[] {
    const { timeOfDay, sky } = setup;
    const sunny = timeOfDay !== "night" && sky.ceiling === null && sky.rain === 0;
    return sunny ? createThermals() : [];
}

/** Where the cumulus stand: at cloud base on top of each tilted column. */
export function cloudsOver(thermals: Thermal[], setup: ScenarioSetup): CloudAnchor[] | null {
    if (thermals.length === 0) return null;
    const top = tilt(setup.weather, CLOUD_BASE - setup.target.airport.elevation, new Vector3());
    return thermals.map((thermal) => ({
        east: thermal.east + top.x,
        south: thermal.south + top.z,
        radius: thermal.radius,
    }));
}

export class GliderFlight {
    readonly vario = new Variometer();
    readonly winch: Winch;
    readonly clouds: CloudAnchor[] | null;
    private pending: Report | null = null;
    private broken: BreakData | null = null;
    private climbTime = 0;
    private startHeight: number | null = null;
    private best = 0;
    private average = 0;
    private finished = false;
    private readonly lift = new Float32Array(36);

    constructor(
        private readonly setup: ScenarioSetup,
        model: FlightModel,
        thermals: Thermal[],
        readonly wind: WindField
    ) {
        this.winch = model.winch!;
        this.clouds = cloudsOver(thermals, setup);
        if (setup.start.kind !== "ground") return;
        const { end, airport } = setup.departure;
        const winch = pointOnRunway(end, airport.runwayLength + 60, 0, 0);
        this.winch.place(winch);
        if (setup.definition.id === "cableBreak") {
            const feet = 90 + seededRandom(setup.seed)() * 610;
            this.winch.breakHeight = feet * 0.3048;
        }
    }

    /** The launch key: starts on the ground, releases in the air. */
    pressLaunch(state: AircraftState): string | undefined {
        if (this.winch.start()) return "开始信号：拉紧绳索";
        if (this.winch.release(state.position.y)) return "脱钩";
        return undefined;
    }

    /** Keeps a keyboard pilot's wings level and, for beginners, flies the climb. */
    assist(controls: ControlInputs, state: AircraftState, keys: { pitch: boolean; roll: boolean }) {
        const { winch } = this;
        if (winch.status !== "pulling" || this.setup.difficulty === "realistic") return;
        const limit = (value: number) => Math.max(-1, Math.min(1, value));
        if (!keys.roll) {
            const rate = -state.angularVelocity.z;
            controls.aileron = limit(controls.aileron - state.bank * 0.05 - rate);
        }
        if (keys.pitch || this.setup.difficulty !== "beginner") return;
        const height = winch.feet(state.position.y) * 0.3048;
        const target = state.indicatedAirspeed > 40 ? Math.min(40, 8 + height * 0.35) : 3;
        const error = (target - state.pitch) * 0.08 - state.angularVelocity.x * 1.5;
        controls.elevator = limit(error);
    }

    update(delta: number, state: AircraftState, runwayLength: number): void {
        const vario = this.vario.update(state, delta);
        const winch = this.winch;
        if (winch.status === "broken" && !this.broken && winch.endHeight !== null) {
            const feet = winch.endHeight / 0.3048;
            const { end } = this.setup.departure;
            const { along } = runwayCoordinates(end, state.position);
            this.broken = {
                feet,
                expected: breakDecision(feet, along, runwayLength),
                turnedBack: false,
                slowest: 99,
            };
        }
        if (this.broken && !state.onGround) {
            const turned = headingDifference(this.setup.departure.end.heading, state.heading);
            if (Math.abs(turned) > 100) this.broken.turnedBack = true;
            if (state.heightAboveGround > 10 && state.indicatedAirspeed < this.broken.slowest) {
                this.broken.slowest = state.indicatedAirspeed;
            }
        }
        if (this.setup.definition.id === "thermal") this.climb(delta, state, vario);
        this.recordLift(state, vario);
    }

    private climb(delta: number, state: AircraftState, vario: number): void {
        if (this.finished) return;
        const height = state.position.y;
        this.startHeight ??= height;
        this.climbTime += delta;
        this.average += (vario - this.average) * Math.min(1, delta / 8);
        if (this.climbTime > 10) this.best = Math.max(this.best, this.average);
        const feet = (height - this.setup.target.airport.elevation) / 0.3048;
        if (feet < THERMAL_GOAL) return;
        this.finished = true;
        const gain = height - this.startHeight;
        this.pending = climbCard({ gain, time: this.climbTime, best: this.best });
    }

    private recordLift(state: AircraftState, vario: number): void {
        const heading = state.heading - state.turnRate * 1.2;
        this.lift[Math.floor((((heading % 360) + 360) % 360) / 10) % 36] = vario;
    }

    /** True while the glider points towards the side of the circle with the most lift. */
    private shift(state: AircraftState): boolean {
        if (state.bank > -20) return false;
        let strongest = 0;
        let weakest = 0;
        for (let index = 1; index < 36; index++) {
            if (this.lift[index] > this.lift[strongest]) strongest = index;
            if (this.lift[index] < this.lift[weakest]) weakest = index;
        }
        if (this.lift[strongest] - this.lift[weakest] < 0.8) return false;
        // In a left turn the strong spot lies 90 degrees right of the heading flown there.
        const wanted = strongest * 10 + 5 + 90;
        return Math.abs(headingDifference(wanted, state.heading)) < 25;
    }

    view(state: AircraftState): GliderView {
        const { winch, setup } = this;
        return {
            scenario: setup.definition.id,
            winch: winch.status,
            winchTime: winch.elapsed,
            automaticRelease: winch.automatic,
            countdown: winch.status === "signal" ? Math.ceil(SIGNAL_TIME - winch.elapsed) : 0,
            vario: this.vario.value,
            shift: this.shift(state),
            goal: THERMAL_GOAL,
        };
    }

    takeReport(): Report | null {
        const report = this.pending;
        this.pending = null;
        return report;
    }

    /** The cable break exercise judges the decision instead of the touchdown point. */
    landing(report: LandingReport): Report | null {
        return this.broken && this.setup.definition.id === "cableBreak"
            ? cableBreakCard(this.broken, report)
            : null;
    }
}
