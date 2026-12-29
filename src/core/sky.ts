/**
 * Visibility, low overcast and rain. The fog shader and the "runway in sight" logic share this
 * model: extinction is piecewise constant in height, so a sight line is integrated exactly.
 */
import type { SkyConditions } from "./types";

export const CLEAR_SKY: SkyConditions = { visibility: 40000, ceiling: null, rain: 0 };

/** Height of the solid layer above its base, metres. Above it the sky is clear. */
export const OVERCAST_DEPTH = 600;
/** Visibility inside the layer, metres. */
export const CLOUD_VISIBILITY = 60;
/** Optical depth at which an object keeps 5 % of its contrast (definition of visibility). */
export const VISUAL_LIMIT = 3;

/** Integral of the extinction from sea level up to `height` metres. */
export function extinctionBelow(sky: SkyConditions, height: number): number {
    const haze = VISUAL_LIMIT / sky.visibility;
    if (sky.ceiling === null) return haze * height;
    const layer = VISUAL_LIMIT / CLOUD_VISIBILITY;
    const clear = VISUAL_LIMIT / CLEAR_SKY.visibility;
    const top = sky.ceiling + OVERCAST_DEPTH;
    return (
        haze * Math.min(height, sky.ceiling) +
        layer * Math.max(0, Math.min(height, top) - sky.ceiling) +
        clear * Math.max(0, height - top)
    );
}

/** Optical depth of a sight line of `range` metres between two heights above sea level. */
export function opticalDepth(sky: SkyConditions, from: number, to: number, range: number): number {
    const step = Math.abs(to - from) < 0.5 ? 0.5 : to - from;
    const mean = (extinctionBelow(sky, from + step) - extinctionBelow(sky, from)) / step;
    return mean * range;
}

export function inSight(sky: SkyConditions, from: number, to: number, range: number): boolean {
    return opticalDepth(sky, from, to, range) < VISUAL_LIMIT;
}
