/**
 * Aerial perspective for every fogged material, sharing its colour function with the sky dome.
 * Scene fog carries the time of day and the weather in Fog.near and Fog.far, see weather.ts.
 * Materials that define FOG_LIGHT (light points) fade out instead of turning into haze.
 */
import { Fog, ShaderChunk } from "three";
import { CLEAR_SKY } from "../core/sky";
import type { SkyConditions, TimeOfDay } from "../core/types";
import { PRESET_GLSL, SKY_PRESETS, TIMES_OF_DAY } from "./sky-presets";
import { encodeFog } from "./weather";
import { WEATHER_GLSL } from "./weather-glsl";

/** Extinction coefficient at sea level; gives roughly 40 km visibility at noon. */
const EXTINCTION: Record<TimeOfDay, number> = {
    dawn: 8.5e-5,
    noon: 6.2e-5,
    dusk: 7.5e-5,
    night: 5.5e-5,
};

/** Returns display-space colour, without sun disc, stars or cirrus. */
export const SKY_GLSL = /* glsl */ `
${PRESET_GLSL}
${WEATHER_GLSL}
vec3 atmosphereSky(vec3 direction, int preset) {
    float up = clamp(direction.y, 0.0, 1.0);
    vec3 sun = SKY_SUN[preset];
    float towardsSun = dot(normalize(direction.xz + vec2(1e-5)), normalize(sun.xz)) * 0.5 + 0.5;
    vec3 horizon = mix(SKY_HORIZON[preset], SKY_HORIZON_SUN[preset], towardsSun * towardsSun * towardsSun);
    vec3 color = mix(horizon, SKY_ZENITH[preset], 1.0 - pow(1.0 - up, 3.2));
    float facing = max(dot(direction, sun), 0.0);
    float glow = pow(facing, 6.0) * 0.18 + pow(facing, 60.0) * 0.22;
    return mix(color, SKY_GLOW[preset], glow);
}
`;

const PARS_VERTEX = /* glsl */ `
#ifdef USE_FOG
    varying vec3 vFogOffset;
#endif
`;

const VERTEX = /* glsl */ `
#ifdef USE_FOG
    // View space back to a world-aligned offset from the camera.
    vFogOffset = transpose(mat3(viewMatrix)) * mvPosition.xyz;
#endif
`;

const PARS_FRAGMENT = /* glsl */ `
#ifdef USE_FOG
    uniform vec3 fogColor;
    varying vec3 vFogOffset;
    #ifdef FOG_EXP2
        uniform float fogDensity;
    #else
        uniform float fogNear;
        uniform float fogFar;
    #endif
    ${SKY_GLSL}
#endif
`;

const FRAGMENT = /* glsl */ `
#ifdef USE_FOG
{
    #ifdef FOG_EXP2
        int preset = 1;
        float ceiling = -1.0;
        float haze = 0.0;
        float clearExtinction = fogDensity;
    #else
        int packed = int(fogNear + 0.5);
        int preset = packed - (packed / 4) * 4;
        float ceiling = float(packed / 4) - 1.0;
        float haze = fogFar;
        const float CLEAR[4] = float[4](${EXTINCTION.dawn.toFixed(8)}, ${EXTINCTION.noon.toFixed(8)}, ${EXTINCTION.dusk.toFixed(8)}, ${EXTINCTION.night.toFixed(8)});
        float clearExtinction = CLEAR[preset];
    #endif
    float range = length(vFogOffset);
    vec3 direction = vFogOffset / max(range, 1e-3);
    // Clear air thins exponentially with height; average it along the ray.
    float eye = max(cameraPosition.y, 0.0) / 2200.0;
    float target = max(cameraPosition.y + vFogOffset.y, 0.0) / 2200.0;
    float difference = target - eye;
    float density = abs(difference) < 0.01 ? exp(-eye) : (exp(-eye) - exp(-target)) / difference;
    float depth = clearExtinction * density * range;
    vec3 parts = vec3(0.0);
    if (haze > 0.0) {
        parts = weatherDepth(cameraPosition.y, cameraPosition.y + vFogOffset.y, range, haze, ceiling);
        depth = max(depth, parts.x + parts.y + parts.z);
    }
    float amount = 1.0 - exp(-depth);
    amount = max(amount, smoothstep(36000.0, 57000.0, range));
    #ifdef FOG_LIGHT
    if (haze > 0.0) {
        // Lamps carry further than the ground: half the optical depth.
        gl_FragColor.a *= 1.0 - smoothstep(1.0, 3.5, depth * 0.5);
    } else
    #endif
    {
        vec3 horizon = atmosphereSky(vec3(direction.x, max(direction.y, 0.0), direction.z), preset);
        vec3 tone = mix(SKY_HAZE[preset], horizon, smoothstep(0.15, 0.85, amount));
        float total = parts.x + parts.y + parts.z;
        if (total > 0.0) {
            vec3 veil = veilColour(preset, cameraPosition.y, ceiling)
                * cloudTops(direction, cameraPosition, ceiling);
            float gloom = ceiling < 0.0 ? haziness(haze) : 1.0;
            tone = (mix(tone, veil, gloom) * parts.x + veil * parts.y + tone * parts.z) / total;
        }
        gl_FragColor.rgb = mix(gl_FragColor.rgb, tone, amount);
    }
}
#endif
`;

/** Must run before the first material is compiled. */
export function installAtmosphereFog(): void {
    ShaderChunk.fog_pars_vertex = PARS_VERTEX;
    ShaderChunk.fog_vertex = VERTEX;
    ShaderChunk.fog_pars_fragment = PARS_FRAGMENT;
    ShaderChunk.fog_fragment = FRAGMENT;
}

export function createAtmosphereFog(): Fog {
    const fog = new Fog(SKY_PRESETS.noon.horizon);
    setAtmosphereFog(fog, "noon", CLEAR_SKY);
    return fog;
}

export function setAtmosphereFog(fog: Fog, timeOfDay: TimeOfDay, sky: SkyConditions): void {
    fog.color.setHex(SKY_PRESETS[timeOfDay].horizon);
    const { near, far } = encodeFog(TIMES_OF_DAY.indexOf(timeOfDay), sky);
    fog.near = near;
    fog.far = far;
}
