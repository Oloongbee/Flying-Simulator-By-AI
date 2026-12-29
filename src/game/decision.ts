/** Low visibility: the drawn weather, the pilot's view of the runway and the decision height. */
import { Vector3 } from "three";
import { inSight } from "../core/sky";
import type { AircraftSpec, AircraftState, SkyConditions, WeatherSettings } from "../core/types";
import { seededRandom } from "./random";
import { FEET_PER_METRE, runwayCoordinates, type RunwayTarget } from "./runway";

/** Feet above the runway. */
export const DECISION_HEIGHT = 200;
const WARNING_HEIGHT = 320;
const FOOT = 0.3048;

/** Low cloud or thick haze: the coach then calls the decision height. */
export function isPoorSky(sky: SkyConditions, elevation: number): boolean {
    const lowCloud = sky.ceiling !== null && sky.ceiling - elevation < 1000 * FOOT;
    return lowCloud || sky.visibility < 5000;
}

/** Rain with a light wind, and one of two equally likely cloud bases. */
export function lowVisibilityWeather(
    seed: number,
    elevation: number
): { sky: SkyConditions; weather: WeatherSettings } {
    const visible = seededRandom(seed)() < 0.5;
    const sky = {
        visibility: visible ? 1800 : 350,
        ceiling: elevation + (visible ? 330 : 90) * FOOT,
        rain: 0.7,
    };
    const weather = { windDirection: 100, windSpeed: 4, gustSpeed: 5, turbulence: 0.08 };
    return { sky, weather };
}

const eye = new Vector3();

/** Whether the threshold can be seen from the pilot's eye. */
export function runwayVisible(
    sky: SkyConditions,
    spec: AircraftSpec,
    state: AircraftState,
    target: RunwayTarget
): boolean {
    eye.copy(spec.eyePosition).applyQuaternion(state.orientation).add(state.position);
    const { threshold } = target.end;
    return inSight(sky, eye.y, threshold.y, eye.distanceTo(threshold));
}

export type SightStage = "approaching" | "visible" | "missed";

export class DecisionMonitor {
    /** Latched at the decision height; null before it. */
    inSightAtDecision: boolean | null = null;
    stage: SightStage | null = null;
    private readonly coordinates = { along: 0, cross: 0 };

    constructor(
        private readonly spec: AircraftSpec,
        private readonly sky: SkyConditions,
        private readonly target: RunwayTarget
    ) {}

    update(state: AircraftState): void {
        const { end, airport } = this.target;
        const height = (state.position.y - airport.elevation) * FEET_PER_METRE;
        const { along, cross } = runwayCoordinates(end, state.position, this.coordinates);
        // A go-around that reaches 600 ft starts over.
        if (height > 600) this.inSightAtDecision = null;
        const approaching =
            !state.onGround && along < 200 && along > -6000 && Math.abs(cross) < 600;
        // Height of the wheels, as the radio altimeter reads it.
        const wheels = state.heightAboveGround * FEET_PER_METRE;
        if (approaching && this.inSightAtDecision === null && state.verticalSpeed < -100) {
            if (wheels <= DECISION_HEIGHT) {
                this.inSightAtDecision = runwayVisible(this.sky, this.spec, state, this.target);
            }
        }
        if (this.inSightAtDecision !== null) {
            const done = wheels < 60 || state.onGround;
            this.stage = done ? null : this.inSightAtDecision ? "visible" : "missed";
        } else {
            const near = approaching && wheels <= WARNING_HEIGHT && state.verticalSpeed < -100;
            this.stage = near ? "approaching" : null;
        }
    }
}
