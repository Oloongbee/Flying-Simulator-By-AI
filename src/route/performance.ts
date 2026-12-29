/** Climb, descent and speed figures the route planner and the crew work with. */
import type { AircraftSpec } from "../core/types";
import { CLIMB_RATES } from "../autoflight/guidance";

export const FOOT = 0.3048;
const NAUTICAL_MILE = 1852;
const GLIDE_SLOPE = Math.tan((3 * Math.PI) / 180);
const AIMING_POINT = 300;
/** Metres lost per metre flown; leaves the jets enough drag to slow down. */
export const DESCENT_GRADIENT = 0.04;

/** Knots indicated between the airports: nobody flies faster than 250 this low. */
export const routeSpeed = (spec: AircraftSpec): number => Math.min(spec.speeds.cruise, 250);

/** Metres gained per metre flown, with a reserve. */
export function climbGradient(spec: AircraftSpec): number {
    const climb = (CLIMB_RATES[spec.id][0] * FOOT) / 60;
    return (0.75 * climb) / (routeSpeed(spec) * 0.5144 * 1.08);
}

/** Metres before the threshold where the glide slope is met. */
export const interceptDistance = (spec: AircraftSpec, share = 1): number =>
    Math.max(4, spec.pattern.finalLength) * NAUTICAL_MILE * share;

/** Altitude held until the glide slope comes down to the aircraft, metres. */
export function interceptAltitude(spec: AircraftSpec, elevation: number, share = 1): number {
    const height = (interceptDistance(spec, share) + AIMING_POINT) * GLIDE_SLOPE;
    return Math.floor((elevation + height) / (100 * FOOT)) * 100 * FOOT;
}

/** Metres from the entry to the approach at which the crew starts slowing down. */
export const slowingDistance = (spec: AircraftSpec): number =>
    Math.max(3000, (routeSpeed(spec) - spec.speeds.pattern) * 220);
