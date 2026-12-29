/**
 * The height model of src/core/sky.ts in GLSL, plus the colours of grey weather.
 * Heights are metres above sea level; `ceiling` is negative without an overcast.
 */
import { CLEAR_SKY, CLOUD_VISIBILITY, OVERCAST_DEPTH, VISUAL_LIMIT } from "../core/sky";
import { GREY_VISIBILITY } from "./weather";

const float = (value: number): string => value.toFixed(8);

export const WEATHER_GLSL = /* glsl */ `
const float OVERCAST_DEPTH = ${float(OVERCAST_DEPTH)};
const float LAYER_EXTINCTION = ${float(VISUAL_LIMIT / CLOUD_VISIBILITY)};
const float ABOVE_EXTINCTION = ${float(VISUAL_LIMIT / CLEAR_SKY.visibility)};

/* Underside and top of cloud or haze: dawn, noon, dusk, night. */
const vec3 VEIL_UNDER[4] = vec3[4](vec3(0.56, 0.57, 0.62), vec3(0.66, 0.69, 0.72), vec3(0.45, 0.43, 0.49), vec3(0.040, 0.052, 0.082));
const vec3 VEIL_TOP[4] = vec3[4](vec3(0.87, 0.82, 0.82), vec3(0.90, 0.92, 0.94), vec3(0.78, 0.68, 0.66), vec3(0.095, 0.120, 0.180));

/* Integral of the extinction from sea level, split into haze, cloud layer and clear air above. */
vec3 extinctionParts(float height, float haze, float ceiling) {
    if (ceiling < 0.0) return vec3(haze * height, 0.0, 0.0);
    float top = ceiling + OVERCAST_DEPTH;
    return vec3(
        haze * min(height, ceiling),
        LAYER_EXTINCTION * max(0.0, min(height, top) - ceiling),
        ABOVE_EXTINCTION * max(0.0, height - top));
}

/* Optical depth of a sight line, part by part. */
vec3 weatherDepth(float from, float to, float range, float haze, float ceiling) {
    float rise = abs(to - from) < 0.5 ? 0.5 : to - from;
    vec3 parts = extinctionParts(from + rise, haze, ceiling) - extinctionParts(from, haze, ceiling);
    return parts / rise * range;
}

/* 0 on a clear day, 1 in mist. */
float haziness(float haze) {
    float visibility = ${float(VISUAL_LIMIT)} / max(haze, 1e-6);
    return clamp(log(${float(CLEAR_SKY.visibility)} / visibility) / ${float(Math.log(CLEAR_SKY.visibility / GREY_VISIBILITY))}, 0.0, 1.0);
}

/* Grey below the layer, white inside, pale seen from above. */
vec3 veilColour(int preset, float eye, float ceiling) {
    float above = ceiling < 0.0 ? 0.0 : smoothstep(ceiling, ceiling + OVERCAST_DEPTH, eye);
    return mix(VEIL_UNDER[preset], VEIL_TOP[preset], above);
}

float veilNoise(vec2 point) {
    vec2 cell = floor(point);
    vec2 t = fract(point);
    t = t * t * (3.0 - 2.0 * t);
    vec4 corner = vec4(dot(cell, vec2(1.0, 57.0))) + vec4(0.0, 1.0, 57.0, 58.0);
    vec4 value = fract(sin(corner * 12.9898) * 43758.5453);
    return mix(mix(value.x, value.y, t.x), mix(value.z, value.w, t.x), t.y);
}

/* Billows on the cloud tops, so that the floor below an aircraft has shape; 1 elsewhere. */
float cloudTops(vec3 direction, vec3 eye, float ceiling) {
    float height = eye.y - ceiling - OVERCAST_DEPTH;
    if (ceiling < 0.0 || height <= 0.0 || direction.y >= 0.0) return 1.0;
    float reach = height / max(-direction.y, 1e-4);
    vec2 point = eye.xz + direction.xz * reach;
    float billows = veilNoise(point / 900.0) * 0.65 + veilNoise(point / 260.0) * 0.35 - 0.5;
    float fade = smoothstep(0.004, 0.06, -direction.y) * smoothstep(0.0, 60.0, height);
    return 1.0 + billows * 0.3 * fade;
}

/* Share of the sky hidden by cloud or haze along a ray to infinity. */
float skyVeil(vec3 direction, float eye, float haze, float ceiling) {
    if (haze <= 0.0) return 0.0;
    if (ceiling < 0.0) {
        float depth = haze * ${float(OVERCAST_DEPTH)} / max(direction.y, 0.015);
        return (1.0 - exp(-depth)) * haziness(haze);
    }
    vec3 parts;
    if (eye < ceiling) {
        parts = extinctionParts(20000.0, haze, ceiling) - extinctionParts(eye, haze, ceiling);
    } else if (direction.y >= 0.0) {
        parts = extinctionParts(20000.0, haze, ceiling) - extinctionParts(eye, haze, ceiling);
    } else {
        parts = extinctionParts(eye, haze, ceiling) - extinctionParts(0.0, haze, ceiling);
    }
    float slant = max(eye < ceiling ? direction.y : abs(direction.y), 0.015);
    return 1.0 - exp(-(parts.x + parts.y) / slant);
}
`;
