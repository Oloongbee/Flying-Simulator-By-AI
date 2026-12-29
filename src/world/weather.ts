/** Weather derived from SkyConditions: fog encoding and lighting. No WebGL, so it is testable. */
import { CLEAR_SKY, OVERCAST_DEPTH, VISUAL_LIMIT } from "../core/sky";
import type { LightingState, SkyConditions, TimeOfDay } from "../core/types";
import { applyPreset } from "./sky-presets";

/** Visibility at which the haze has turned fully grey. */
export const GREY_VISIBILITY = 5000;

export function isWeather(sky: SkyConditions): boolean {
    return sky.ceiling !== null || sky.visibility < CLEAR_SKY.visibility;
}

/**
 * Fog.near = time-of-day index + 4 * (ceiling in metres + 1, or 0 without one);
 * Fog.far = haze extinction per metre, 0 for a clear sky.
 */
export function encodeFog(preset: number, sky: SkyConditions): { near: number; far: number } {
    const code = sky.ceiling === null ? 0 : Math.max(0, Math.round(sky.ceiling)) + 1;
    return { near: preset + 4 * code, far: isWeather(sky) ? VISUAL_LIMIT / sky.visibility : 0 };
}

/** 0 on a clear day … 1 in mist, on a logarithmic scale. */
export function haziness(sky: SkyConditions): number {
    const span = Math.log(CLEAR_SKY.visibility / GREY_VISIBILITY);
    const level = Math.log(CLEAR_SKY.visibility / sky.visibility) / span;
    return Math.min(1, Math.max(0, level));
}

/** 1 below the overcast, 0 above it or without one. */
export function coverAt(sky: SkyConditions, height: number): number {
    if (sky.ceiling === null) return 0;
    const t = Math.min(1, Math.max(0, (height - sky.ceiling) / OVERCAST_DEPTH));
    return 1 - t * t * (3 - 2 * t);
}

/** How brightly the aerodrome lights are switched on for daytime poor visibility. */
export function lightBoost(sky: SkyConditions): number {
    return Math.max(haziness(sky), sky.ceiling === null ? 0 : 0.6, sky.rain > 0 ? 0.6 : 0);
}

function blend(from: number, to: number, amount: number): number {
    let result = 0;
    for (let shift = 16; shift >= 0; shift -= 8) {
        const start = (from >> shift) & 255;
        const end = (to >> shift) & 255;
        result |= Math.round(start + (end - start) * amount) << shift;
    }
    return result;
}

function grey(color: number): number {
    const sum = ((color >> 16) & 255) + ((color >> 8) & 255) + (color & 255);
    return Math.round(sum / 3) * 0x010101;
}

/** Preset lighting dimmed by the weather above a viewer at `height`; always starts afresh. */
export function applyWeatherLighting(
    lighting: LightingState,
    timeOfDay: TimeOfDay,
    sky: SkyConditions,
    height: number
): void {
    applyPreset(lighting, timeOfDay);
    const cover = coverAt(sky, height);
    // Haze alone dims the sun less than a solid layer does.
    const haze = sky.ceiling === null ? haziness(sky) : 0;
    lighting.sunIntensity *= (1 - 0.9 * cover) * (1 - 0.6 * haze);
    lighting.ambientIntensity *= 1 + 0.3 * cover + 0.15 * haze - 0.1 * sky.rain * cover;
    lighting.exposure *= 1 - 0.07 * cover;
    const dull = Math.max(cover, haze);
    if (dull === 0) return;
    lighting.sunColor = blend(lighting.sunColor, grey(lighting.sunColor), 0.8 * dull);
    lighting.skyColor = blend(lighting.skyColor, grey(lighting.skyColor), 0.75 * dull);
}
