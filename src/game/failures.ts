/** The hidden engine failure on take-off, and the rudder help that follows it. */
import { approach, Plant } from "../autoflight/plant";
import type { AircraftSpec, AircraftState, ControlInputs, EngineState } from "../core/types";
import { isLight } from "./aircraft-profile";
import { seededRandom } from "./random";
import { FEET_PER_METRE } from "./runway";
import type { Difficulty } from "./scenarios";

/** Below this speed a failure means stopping on the runway, above it flying on. */
export function decisionSpeed(spec: AircraftSpec): number {
    return spec.speeds.rotate - 5;
}

export interface FailurePlan {
    /** 0 is the left-most engine. */
    engine: number;
    reject: boolean;
    /** Fails at this indicated speed, or else at this height above ground in feet. */
    speed: number | null;
    height: number | null;
}

export function drawFailure(spec: AircraftSpec, seed: number): FailurePlan {
    const random = seededRandom(seed);
    const reject = random() < 0.5;
    const engine = Math.floor(random() * spec.engineCount);
    const spread = random();
    const between = (low: number, high: number) => Math.round(low + (high - low) * spread);
    if (isLight(spec)) {
        return reject
            ? { engine, reject, speed: between(22, 40), height: null }
            : { engine, reject, speed: null, height: between(500, 700) };
    }
    if (reject) {
        const limit = decisionSpeed(spec);
        return { engine, reject, speed: between(limit * 0.6, limit - 12), height: null };
    }
    // The only engine of a fighter stops high enough to glide back to the runway.
    if (spec.flyByWire === "fighter") {
        return { engine, reject, speed: null, height: between(2500, 4000) };
    }
    // Either just after the decision speed or in the first seconds of the climb.
    return random() < 0.5
        ? {
              engine,
              reject,
              speed: between(decisionSpeed(spec) + 4, spec.speeds.rotate + 3),
              height: null,
          }
        : { engine, reject, speed: null, height: between(25, 130) };
}

export interface FailureRecord {
    engine: number;
    time: number;
    speed: number;
    onGround: boolean;
    /** The right answer was to stop. */
    reject: boolean;
}

/** True when the drawn moment of the failure has come. */
export function failureDue(plan: FailurePlan, state: AircraftState, throttle: number): boolean {
    if (plan.height !== null) return state.heightAboveGround * FEET_PER_METRE >= plan.height;
    return throttle > 0.5 && state.indicatedAirspeed >= (plan.speed ?? 0);
}

export function failureRecord(
    spec: AircraftSpec,
    engine: number,
    state: AircraftState
): FailureRecord {
    const speed = state.indicatedAirspeed;
    const onGround = state.onGround;
    const limit = isLight(spec) ? Infinity : decisionSpeed(spec);
    return { engine, time: state.time, speed, onGround, reject: onGround && speed < limit };
}

/** Every engine that has not failed is turning: what the starter looks at. */
export function healthyEnginesRunning(engines: EngineState[]): boolean {
    return engines.every((engine) => engine.running || engine.failed);
}

/** Lets the rudder trim follow the thrust asymmetry for keyboard pilots. */
export class RudderHelp {
    private readonly plant: Plant;

    constructor(private readonly spec: AircraftSpec) {
        this.plant = new Plant(spec);
    }

    apply(
        controls: ControlInputs,
        state: AircraftState,
        difficulty: Difficulty,
        delta: number
    ): void {
        if (this.spec.engineKind === "piston" || difficulty === "realistic") return;
        if (!state.engines.some((engine) => engine.failed)) return;
        if (state.heightAboveGround < 3) {
            controls.rudderTrim = approach(controls.rudderTrim, 0, 0.2 * delta);
            return;
        }
        this.plant.update(state);
        controls.rudderTrim = this.plant.followAsymmetry(controls.rudderTrim, state, 3, delta);
    }
}
