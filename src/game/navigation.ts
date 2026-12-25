/** Instrument-landing style guidance to the selected runway. */
import type { Vector3 } from "three";
import type { NavigationState } from "../core/types";
import {
    METRES_PER_NAUTICAL_MILE,
    pointOnRunway,
    runwayCoordinates,
    type RunwayTarget,
} from "./runway";

export const LOCALIZER_FULL_SCALE = 2.5;
export const GLIDE_SLOPE_ANGLE = 3;
export const GLIDE_SLOPE_FULL_SCALE = 0.7;
export const AIMING_POINT = 300;

const DEGREES = 180 / Math.PI;
const coordinates = { along: 0, cross: 0 };

export function createNavigationState(): NavigationState {
    return {
        targetName: "",
        distance: 0,
        bearing: 0,
        localizerDeflection: 0,
        glideSlopeDeflection: 0,
        localizerValid: false,
        glideSlopeValid: false,
    };
}

const clampUnit = (value: number) => Math.max(-1, Math.min(1, value));

export function updateNavigation(
    navigation: NavigationState,
    target: RunwayTarget,
    position: Vector3
): NavigationState {
    const { airport, end } = target;
    runwayCoordinates(end, position, coordinates);
    navigation.targetName = `${airport.name} ${end.designator} 跑道`;
    const east = end.threshold.x - position.x;
    const south = end.threshold.z - position.z;
    const distance = Math.hypot(east, south) / METRES_PER_NAUTICAL_MILE;
    navigation.distance = distance;
    navigation.bearing = (Math.atan2(east, -south) * DEGREES + 360) % 360;

    // The localizer antenna sits at the far end of the runway.
    const toAntenna = airport.runwayLength - coordinates.along;
    const localizerAngle = Math.atan2(coordinates.cross, toAntenna) * DEGREES;
    navigation.localizerDeflection = clampUnit(-localizerAngle / LOCALIZER_FULL_SCALE);
    navigation.localizerValid = distance < 18 && Math.abs(localizerAngle) < 35;

    const toAim = AIMING_POINT - coordinates.along;
    const elevation = Math.atan2(position.y - end.threshold.y, toAim) * DEGREES;
    navigation.glideSlopeDeflection = clampUnit(
        (GLIDE_SLOPE_ANGLE - elevation) / GLIDE_SLOPE_FULL_SCALE
    );
    navigation.glideSlopeValid = toAim > 0 && distance < 10 && Math.abs(localizerAngle) < 8;
    return navigation;
}

/** Position on the glide path `distance` metres before the aiming point. */
export function glidePathPoint(target: RunwayTarget, distance: number) {
    const height = Math.tan(GLIDE_SLOPE_ANGLE / DEGREES) * distance;
    return pointOnRunway(target.end, AIMING_POINT - distance, 0, height);
}
