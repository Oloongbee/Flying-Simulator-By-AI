/** Everything out of the ordinary in one flight: failure, decision height, go-around. */
import type { AircraftSpec, AircraftState } from "../core/types";
import { Aerobatics } from "./aerobatics";
import { GoAroundAssessment, TakeoffAssessment } from "./assessment";
import type { CoachPhase } from "./coach";
import type { EmergencyView } from "./coach-emergency";
import { DecisionMonitor, isPoorSky, runwayVisible } from "./decision";
import {
    drawFailure,
    failureDue,
    failureRecord,
    type FailurePlan,
    type FailureRecord,
} from "./failures";
import { adjustLanding, type Report } from "./reports";
import { FEET_PER_METRE } from "./runway";
import type { ScenarioSetup } from "./scenarios";
import type { LandingReport } from "./scoring";

export class Incident {
    readonly plan: FailurePlan | null;
    failure: FailureRecord | null = null;
    decision: DecisionMonitor | null = null;
    private readonly goAroundWatch: GoAroundAssessment;
    private readonly takeoff: TakeoffAssessment;
    readonly aerobatics: Aerobatics | null;
    private pending: Report | null = null;
    private onFinal = false;
    private wentAround = false;

    constructor(
        private readonly spec: AircraftSpec,
        private readonly setup: ScenarioSetup
    ) {
        const { definition, seed, departure } = setup;
        this.plan = definition.id === "engineFailure" ? drawFailure(spec, seed) : null;
        this.watchDecision();
        this.goAroundWatch = new GoAroundAssessment(spec);
        this.takeoff = new TakeoffAssessment(spec, departure);
        this.aerobatics = definition.id === "aerobatics" ? new Aerobatics() : null;
    }

    /** Call when the target runway has changed. */
    watchDecision(): void {
        const { sky, target } = this.setup;
        const poor = isPoorSky(sky, target.airport.elevation);
        this.decision = poor ? new DecisionMonitor(this.spec, sky, target) : null;
    }

    get goingAround(): boolean {
        return this.goAroundWatch.active;
    }

    /** The go-around key, or the levers and the flight path showing one. */
    goAround(state: AircraftState): void {
        const { airport } = this.setup.target;
        const { sky, target } = this.setup;
        const sight = this.decision ? runwayVisible(sky, this.spec, state, target) : null;
        const inSight = this.decision?.inSightAtDecision ?? sight;
        this.goAroundWatch.start(state, airport.elevation, inSight);
        this.wentAround = true;
        this.onFinal = false;
    }

    /** Call once per frame. `fail` stops an engine of the flight model. */
    update(
        state: AircraftState,
        throttle: number,
        phase: CoachPhase,
        fail: (engine: number) => void
    ): void {
        if (this.plan && !this.failure && failureDue(this.plan, state, throttle)) {
            this.failure = failureRecord(this.spec, this.plan.engine, state);
            fail(this.plan.engine);
        }
        this.decision?.update(state);
        const height = state.heightAboveGround * FEET_PER_METRE;
        if (phase === "final" && height < 600 && height > 40) this.onFinal = true;
        if (phase === "final" && !this.goingAround) this.wentAround = false;
        if (this.onFinal && !state.onGround && throttle > 0.85 && state.verticalSpeed > 200) {
            this.goAround(state);
        }
        if (state.onGround) this.onFinal = false;
        const around = this.goAroundWatch.update(state, this.setup.target.airport.elevation);
        const departed = this.failure && this.takeoff.update(state, throttle, this.failure);
        this.pending = around || departed || this.aerobatics?.update(state) || this.pending;
    }

    /** A finished rejected take-off, continued take-off or go-around, handed out once. */
    takeReport(): Report | null {
        const report = this.pending;
        this.pending = null;
        return report;
    }

    landing(report: LandingReport, state: AircraftState): Report {
        const strict = this.setup.definition.id === "lowVisibility";
        return adjustLanding(report, {
            inSightAtDecision: strict ? (this.decision?.inSightAtDecision ?? null) : null,
            enginesOut: state.engines.every((engine) => engine.failed),
            glideSpeed: this.spec.speeds.glide,
            deadStick: this.spec.flyByWire === "fighter",
        });
    }

    view(state: AircraftState): EmergencyView {
        const record = this.failure;
        const half = (state.engines.length - 1) / 2;
        return {
            failure: record && {
                number: record.engine + 1,
                side: record.engine < half ? -1 : 1,
                reject: record.reject,
                age: state.time - record.time,
            },
            sight: this.decision?.stage ?? null,
            goingAround: this.goingAround,
            wentAround: this.wentAround,
            aerobatics: this.aerobatics?.message(state),
        };
    }
}
