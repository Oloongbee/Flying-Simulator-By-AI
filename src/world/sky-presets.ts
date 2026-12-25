/** Time-of-day table. Lights read it from TypeScript, shaders get the same numbers as constants. */
import { Color, Vector3 } from "three";
import type { LightingState, TimeOfDay } from "../core/types";

export const TIMES_OF_DAY: readonly TimeOfDay[] = ["dawn", "noon", "dusk", "night"];

export interface SkyPreset {
    /** Degrees: compass azimuth and elevation of the sun (moon at night). */
    azimuth: number;
    elevation: number;
    /** Display-space (sRGB) sky colours. */
    zenith: number;
    horizon: number;
    horizonSun: number;
    glow: number;
    /** Aerial perspective tint for middle distances. */
    haze: number;
    cloudLit: number;
    cloudShade: number;
    sunColor: number;
    sunIntensity: number;
    skyColor: number;
    groundColor: number;
    ambientIntensity: number;
    exposure: number;
    nightFactor: number;
}

export const SKY_PRESETS: Record<TimeOfDay, SkyPreset> = {
    dawn: {
        azimuth: 82,
        elevation: 9,
        zenith: 0x4a6da8,
        horizon: 0xbdbfcb,
        horizonSun: 0xf6c49a,
        glow: 0xffb873,
        haze: 0x9fabc4,
        cloudLit: 0xffe0c4,
        cloudShade: 0x8a89a6,
        sunColor: 0xffc08a,
        sunIntensity: 3.2,
        skyColor: 0xa9bce6,
        groundColor: 0x6e6154,
        ambientIntensity: 1.9,
        exposure: 1.15,
        nightFactor: 0.2,
    },
    noon: {
        azimuth: 160,
        elevation: 56,
        zenith: 0x3b6fbe,
        horizon: 0xbdd2e6,
        horizonSun: 0xd4e0ea,
        glow: 0xfff2d8,
        haze: 0x9dbbdd,
        cloudLit: 0xfbfaf7,
        cloudShade: 0x98a7bd,
        sunColor: 0xfff1de,
        sunIntensity: 3.1,
        skyColor: 0xbcd4ff,
        groundColor: 0x7d715c,
        ambientIntensity: 1.35,
        exposure: 1.05,
        nightFactor: 0,
    },
    dusk: {
        azimuth: 279,
        elevation: 7,
        zenith: 0x35508c,
        horizon: 0xb59ea8,
        horizonSun: 0xf7a35c,
        glow: 0xff8a45,
        haze: 0x8c86a8,
        cloudLit: 0xffc191,
        cloudShade: 0x6f6585,
        sunColor: 0xff9a55,
        sunIntensity: 3.0,
        skyColor: 0x95a0d0,
        groundColor: 0x5c4a40,
        ambientIntensity: 1.85,
        exposure: 1.15,
        nightFactor: 0.45,
    },
    night: {
        azimuth: 130,
        elevation: 38,
        zenith: 0x040814,
        horizon: 0x141d30,
        horizonSun: 0x1b263b,
        glow: 0x36456a,
        haze: 0x0e1628,
        cloudLit: 0x39435a,
        cloudShade: 0x141a2a,
        sunColor: 0x9db4e8,
        sunIntensity: 0.7,
        skyColor: 0x3d5184,
        groundColor: 0x14161c,
        ambientIntensity: 1.0,
        exposure: 1.15,
        nightFactor: 1,
    },
};

export function sunDirectionOf(preset: SkyPreset, target = new Vector3()): Vector3 {
    const azimuth = (preset.azimuth * Math.PI) / 180;
    const elevation = (preset.elevation * Math.PI) / 180;
    return target.set(
        Math.sin(azimuth) * Math.cos(elevation),
        Math.sin(elevation),
        -Math.cos(azimuth) * Math.cos(elevation)
    );
}

export function applyPreset(lighting: LightingState, timeOfDay: TimeOfDay): void {
    const preset = SKY_PRESETS[timeOfDay];
    sunDirectionOf(preset, lighting.sunDirection);
    lighting.sunColor = preset.sunColor;
    lighting.sunIntensity = preset.sunIntensity;
    lighting.skyColor = preset.skyColor;
    lighting.groundColor = preset.groundColor;
    lighting.ambientIntensity = preset.ambientIntensity;
    lighting.exposure = preset.exposure;
    lighting.nightFactor = preset.nightFactor;
}

function vector(x: number, y: number, z: number): string {
    return `vec3(${x.toFixed(5)}, ${y.toFixed(5)}, ${z.toFixed(5)})`;
}

/** Display-space colour as a GLSL literal (no working-space conversion). */
function display(hex: number): string {
    return vector(((hex >> 16) & 255) / 255, ((hex >> 8) & 255) / 255, (hex & 255) / 255);
}

function table(name: string, pick: (preset: SkyPreset) => string): string {
    const values = TIMES_OF_DAY.map((time) => pick(SKY_PRESETS[time]));
    return `const vec3 ${name}[4] = vec3[4](${values.join(", ")});\n`;
}

export function presetColor(hex: number): Color {
    return new Color().setHex(hex, "");
}

export const PRESET_GLSL =
    table("SKY_SUN", (preset) => {
        const sun = sunDirectionOf(preset);
        return vector(sun.x, sun.y, sun.z);
    }) +
    table("SKY_ZENITH", (preset) => display(preset.zenith)) +
    table("SKY_HORIZON", (preset) => display(preset.horizon)) +
    table("SKY_HORIZON_SUN", (preset) => display(preset.horizonSun)) +
    table("SKY_GLOW", (preset) => display(preset.glow)) +
    table("SKY_HAZE", (preset) => display(preset.haze));
