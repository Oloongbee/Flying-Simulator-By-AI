/** The game's control pipeline around the real physics, for the autoflight tests. */
import { Vector3 } from "three";
import { AIRCRAFT_SPECS } from "../core/aircraft-specs";
import type { AircraftId, ControlInputs, TouchdownEvent, WeatherSettings } from "../core/types";
import { createNavigationState, updateNavigation } from "../game/navigation";
import type { RunwayTarget } from "../game/runway";
import { createDefaultControls, FlightModel } from "../physics/flight-model";
import { CALM, flatTerrain, FRAME } from "../physics/test-pilot";
import { createWindField } from "../physics/wind";
import { Autoflight } from "./autoflight";
import { FlightControlLaws } from "./flight-control-laws";

export const RUNWAY_LENGTH = 3800;

/** Runway heading east with the threshold at the origin: along = x, right of centre = z. */
const TARGET = {
    airport: { name: "测试", runwayLength: RUNWAY_LENGTH },
    end: { designator: "09", heading: 90, threshold: new Vector3() },
} as unknown as RunwayTarget;

export interface Start {
    along?: number;
    cross?: number;
    altitude?: number;
    heading?: number;
    speed?: number;
    flaps?: number;
    gear?: boolean;
}

export class Rig {
    readonly spec;
    readonly model: FlightModel;
    readonly autoflight: Autoflight;
    readonly laws: FlightControlLaws;
    /** What the pilot holds; levers follow the automation as in the game. */
    readonly pilot: ControlInputs = createDefaultControls();
    readonly controls: ControlInputs = createDefaultControls();
    readonly surface: ControlInputs = createDefaultControls();
    readonly navigation = createNavigationState();
    readonly touchdowns: (TouchdownEvent & { along: number; cross: number })[] = [];
    delta = FRAME;

    constructor(id: AircraftId, weather: WeatherSettings = CALM) {
        this.spec = AIRCRAFT_SPECS[id];
        this.model = new FlightModel(flatTerrain(), createWindField(weather), { aircraft: id });
        this.model.onTouchdown = (event) =>
            this.touchdowns.push({ ...event, along: event.position.x, cross: event.position.z });
        this.autoflight = new Autoflight(this.spec);
        this.laws = new FlightControlLaws(this.spec);
        this.pilot.parkingBrake = false;
    }

    get state() {
        return this.model.state;
    }

    air(start: Start = {}): this {
        const { along = 0, cross = 0, altitude = 900, heading = 90, flaps = 0 } = start;
        const { speed = this.spec.speeds.pattern, gear = false } = start;
        const throttle = this.model.levelThrottle(speed, altitude, flaps, gear, 0);
        this.model.resetInAir({
            position: new Vector3(along, altitude, cross),
            heading,
            airspeedKnots: speed,
            engineRunning: true,
            flaps,
            throttle,
            gearDown: gear,
        });
        Object.assign(this.pilot, { throttle, flapLever: flaps, gearDown: gear });
        this.pilot.elevatorTrim = this.model.trimSetting;
        return this.restart();
    }

    ground(): this {
        this.model.resetOnGround({ position: new Vector3(), heading: 90, engineRunning: true });
        return this.restart();
    }

    private restart(): this {
        this.autoflight.reset(this.state, 90);
        this.laws.reset(this.state);
        updateNavigation(this.navigation, TARGET, this.state.position);
        return this;
    }

    engage(): this {
        this.autoflight.command({ kind: "toggleAutopilot" }, this.state);
        this.autoflight.command({ kind: "toggleAutothrottle" }, this.state);
        return this;
    }

    step(): void {
        Object.assign(this.controls, this.pilot);
        this.autoflight.apply(this.controls, this.state, this.navigation, this.delta);
        const automatic = this.autoflight.state;
        if (automatic.autothrottle) this.pilot.throttle = this.controls.throttle;
        if (automatic.autopilot) {
            this.pilot.elevatorTrim = this.controls.elevatorTrim;
            this.pilot.rudderTrim = this.controls.rudderTrim;
        }
        this.laws.apply(this.controls, this.state, this.surface, this.delta);
        this.model.step(this.surface, this.delta);
        updateNavigation(this.navigation, TARGET, this.state.position);
    }

    run(seconds: number, each: (time: number) => void = () => {}): this {
        const frames = Math.round(seconds / this.delta);
        for (let frame = 0; frame < frames; frame++) {
            each(frame * this.delta);
            this.step();
        }
        return this;
    }

    /** Coupled approach from 10 NM with a 28° intercept until the autopilot lets go. */
    autoland(start: Start = {}): { worstAt200: number; bounced: boolean } {
        const { spec, pilot, state } = this;
        this.air({
            along: -18520,
            cross: 3200,
            altitude: 700,
            heading: 62,
            flaps: spec.flaps.pattern,
            ...start,
        });
        this.engage();
        this.autoflight.command({ kind: "armApproach" }, state);
        pilot.spoilersArmed = true;
        let worstAt200 = 0;
        for (let time = 0; time < 700; time += this.delta) {
            if (this.navigation.distance < 6) {
                pilot.flapLever = spec.flaps.base;
                pilot.gearDown = true;
            }
            if (this.navigation.distance < 4.5) pilot.flapLever = spec.flaps.landing;
            if (this.touchdowns.length > 0) {
                pilot.reverseThrust = state.groundSpeed > 60 ? 1 : 0;
                pilot.brakeLeft = pilot.brakeRight = 0.6;
            }
            this.step();
            const height = state.position.y / 0.3048;
            if (height > 190 && height < 260 && this.touchdowns.length === 0) {
                const toAim = 300 - state.position.x;
                const error = (state.position.y - Math.tan(Math.PI / 60) * toAim) / 0.3048;
                worstAt200 = Math.max(worstAt200, Math.abs(error));
            }
            if (state.crashed) break;
            if (this.touchdowns.length > 0 && state.groundSpeed < 2) break;
        }
        return { worstAt200, bounced: this.touchdowns.length > 1 };
    }
}
