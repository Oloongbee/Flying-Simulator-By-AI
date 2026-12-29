/** Sky dome: shared sky colour plus sun or moon disc, stars and thin cirrus. */
import { BackSide, Mesh, ShaderMaterial, SphereGeometry, Vector2, type Texture } from "three";
import { SKY_GLSL } from "./atmosphere-fog";

const VERTEX = /* glsl */ `
varying vec3 vDirection;
void main() {
    vDirection = position;
    gl_Position = projectionMatrix * vec4(mat3(viewMatrix) * position * 100.0, 1.0);
}
`;

const FRAGMENT = /* glsl */ `
uniform int preset;
uniform float time;
uniform vec2 weather; // haze extinction, ceiling (negative: none)
uniform sampler2D noiseMap;
varying vec3 vDirection;
${SKY_GLSL}

float starField(vec3 direction) {
    vec3 scaled = direction * 260.0;
    vec3 cell = floor(scaled);
    float seed = fract(sin(dot(cell, vec3(12.9898, 78.233, 37.719))) * 43758.5453);
    vec3 centre = cell + 0.5;
    float range = length(scaled - centre);
    return step(0.985, seed) * smoothstep(0.42, 0.05, range) * (0.4 + 40.0 * (seed - 0.985));
}

void main() {
    vec3 direction = normalize(vDirection);
    vec3 color = atmosphereSky(direction, preset);
    vec3 sun = SKY_SUN[preset];
    float facing = dot(direction, sun);
    float above = smoothstep(-0.01, 0.03, direction.y);

    if (preset == 3) {
        color += vec3(0.75, 0.8, 0.95) * starField(direction) * smoothstep(0.02, 0.25, direction.y);
        float disc = smoothstep(0.99992, 0.99995, facing);
        float mare = texture2D(noiseMap, direction.xy * 9.0).r;
        color = mix(color, vec3(0.86, 0.87, 0.9) * (0.75 + 0.35 * mare), disc);
    } else {
        float disc = smoothstep(0.99990, 0.99995, facing);
        color += (vec3(1.0, 0.96, 0.86) * disc + SKY_GLOW[preset] * pow(max(facing, 0.0), 900.0) * 0.5) * above;
    }

    if (direction.y > 0.01) {
        vec2 plane = direction.xz / (direction.y + 0.09) + vec2(time * 0.0006, 0.0);
        // Stretched along one axis so the layer reads as wind-drawn streaks.
        vec2 streak = mat2(0.94, 0.34, -0.34, 0.94) * plane;
        float cover = texture2D(noiseMap, streak * vec2(0.035, 0.13)).g;
        float fibres = texture2D(noiseMap, streak * vec2(0.11, 0.62) + cover * 0.2).b;
        float patches = texture2D(noiseMap, plane * 0.045 + 0.37).a;
        float cirrus = smoothstep(0.45, 0.85, patches) * smoothstep(0.3, 0.9, cover * 0.55 + fibres * 0.55);
        cirrus *= smoothstep(0.02, 0.22, direction.y);
        vec3 tint = preset == 3 ? vec3(0.13, 0.16, 0.23) : mix(vec3(0.94, 0.95, 0.97), SKY_GLOW[preset], preset == 1 ? 0.1 : 0.55);
        color = mix(color, tint, cirrus * 0.42);
    }

    float hidden = skyVeil(direction, cameraPosition.y, weather.x, weather.y);
    if (hidden > 0.0) {
        vec3 veil = veilColour(preset, cameraPosition.y, weather.y)
            * cloudTops(direction, cameraPosition, weather.y);
        if (cameraPosition.y < weather.y && direction.y > 0.0) {
            // Soft lumps on the underside, gone towards the horizon to meet the fog.
            vec2 base = direction.xz / (direction.y + 0.12) + time * 0.004;
            float lumps = texture2D(noiseMap, base * 0.11).g + texture2D(noiseMap, base * 0.37).b - 1.0;
            veil *= 1.0 + (lumps * 0.16 - 0.06) * smoothstep(0.02, 0.35, direction.y);
        }
        color = mix(color, veil, hidden);
    }

    color += (fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453) - 0.5) / 255.0;
    gl_FragColor = vec4(color, 1.0);
}
`;

export interface SkyDome {
    mesh: Mesh;
    setPreset(index: number): void;
    setWeather(haze: number, ceiling: number | null): void;
    update(time: number): void;
}

export function createSkyDome(noiseMap: Texture): SkyDome {
    const material = new ShaderMaterial({
        uniforms: {
            preset: { value: 1 },
            time: { value: 0 },
            weather: { value: new Vector2(0, -1) },
            noiseMap: { value: noiseMap },
        },
        vertexShader: VERTEX,
        fragmentShader: FRAGMENT,
        side: BackSide,
        depthTest: false,
        depthWrite: false,
    });
    const mesh = new Mesh(new SphereGeometry(1, 48, 24), material);
    mesh.name = "sky";
    mesh.frustumCulled = false;
    mesh.renderOrder = -100;
    return {
        mesh,
        setPreset: (index) => {
            material.uniforms.preset.value = index;
        },
        setWeather: (haze, ceiling) => {
            material.uniforms.weather.value.set(haze, ceiling ?? -1);
        },
        update: (time) => {
            material.uniforms.time.value = time;
        },
    };
}
