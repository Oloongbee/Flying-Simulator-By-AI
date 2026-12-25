/** Pure per-aircraft rules derived from the spec: flap schedule, limits and power settings. */
import type { AircraftSpec, FlapDetent } from "../core/types";

export const isLight = (spec: AircraftSpec) => spec.id === "c172";
export const isJet = (spec: AircraftSpec) => spec.engineKind === "turbofan";

/** Index of the detent closest to `degrees`. */
export function detentIndex(spec: AircraftSpec, degrees: number): number {
    let best = 0;
    spec.flapDetents.forEach((detent, index) => {
        const current = spec.flapDetents[best].degrees;
        if (Math.abs(detent.degrees - degrees) < Math.abs(current - degrees)) best = index;
    });
    return best;
}

export function detentAt(spec: AircraftSpec, degrees: number): FlapDetent {
    return spec.flapDetents[detentIndex(spec, degrees)];
}

export function stepDetent(spec: AircraftSpec, degrees: number, direction: 1 | -1): number {
    const index = detentIndex(spec, degrees) + direction;
    const last = spec.flapDetents.length - 1;
    return spec.flapDetents[Math.max(0, Math.min(last, index))].degrees;
}

/** Speed limit for a flap angle that may still be travelling between two detents. */
export function flapSpeedLimit(spec: AircraftSpec, degrees: number): number | null {
    if (degrees < 0.5) return null;
    const detent =
        spec.flapDetents.find((item) => item.degrees >= degrees - 0.5) ??
        spec.flapDetents[spec.flapDetents.length - 1];
    return detent.maximumSpeed;
}

/** Speed at which the flaps should be fully retracted after take-off. */
export function cleanSpeed(spec: AircraftSpec): number {
    return spec.speeds.minimumClean + 10;
}

export interface ThrottleModel {
    levelThrottle?(
        airspeedKnots: number,
        altitudeMetres: number,
        flaps: number,
        gearDown: boolean,
        pathDegrees: number
    ): number;
}

export interface ThrottleCondition {
    airspeedKnots: number;
    altitude: number;
    flaps: number;
    gearDown: boolean;
    pathDegrees: number;
}

/** Throttle that holds the flight condition; falls back to the spec until the physics offers it. */
export function throttleFor(
    model: ThrottleModel,
    spec: AircraftSpec,
    condition: ThrottleCondition
): number {
    const { airspeedKnots, altitude, flaps, gearDown, pathDegrees } = condition;
    // PHYSICS SWITCH: FlightModel.levelThrottle is used as soon as it exists.
    if (model.levelThrottle) {
        return model.levelThrottle(airspeedKnots, altitude, flaps, gearDown, pathDegrees);
    }
    const { cruise, pattern, final } = spec.throttleHints;
    if (pathDegrees < 0) return final;
    return flaps > 0 ? pattern : cruise;
}
