/** Sea surface at y = 0: Fresnel sky reflection, sun glitter, shallows and surf. */
import {
    CircleGeometry,
    Mesh,
    ShaderMaterial,
    UniformsLib,
    UniformsUtils,
    type Texture,
    type Vector3,
} from "three";
import { SKY_GLSL } from "./atmosphere-fog";
import { SHORE_WIDTH } from "./harbor/plan";
import { HARBOR_AIRPORT, HARBOR_ISLAND, WORLD_EXTENT } from "./layout";
import { CELL_SIZE, GRID_ORIGIN } from "./terrain-data";

const corner = (u: number, v: number): string =>
    `${(HARBOR_AIRPORT.center.x + u).toFixed(1)}, ${(HARBOR_AIRPORT.center.z + v).toFixed(1)}`;

const VERTEX = /* glsl */ `
#include <fog_pars_vertex>
varying vec3 vSurface;
void main() {
    vec4 world = modelMatrix * vec4(position, 1.0);
    vSurface = world.xyz;
    vec4 mvPosition = viewMatrix * world;
    gl_Position = projectionMatrix * mvPosition;
    #include <fog_vertex>
}
`;

const FRAGMENT = /* glsl */ `
#include <fog_pars_fragment>
#ifndef USE_FOG
    ${SKY_GLSL}
#endif
uniform sampler2D noiseMap;
uniform highp sampler2D heightMap;
uniform int preset;
uniform float time;
varying vec3 vSurface;
const vec2 ISLAND_MIN = vec2(${corner(HARBOR_ISLAND.west, HARBOR_ISLAND.north)});
const vec2 ISLAND_MAX = vec2(${corner(HARBOR_ISLAND.east, HARBOR_ISLAND.south)});

vec2 waveSlope(vec2 world, float scale, vec2 drift) {
    vec2 uv = world / scale + drift * time / scale;
    float texel = 1.0 / 128.0;
    float centre = texture2D(noiseMap, uv).r;
    float east = texture2D(noiseMap, uv + vec2(texel, 0.0)).r;
    float south = texture2D(noiseMap, uv + vec2(0.0, texel)).r;
    return vec2(east - centre, south - centre);
}

// The island is not in the heightmap: shallows shelve away from its rock revetment.
float islandDepth(vec2 world) {
    vec2 outside = max(max(ISLAND_MIN - world, world - ISLAND_MAX), 0.0);
    return (length(outside) - ${SHORE_WIDTH.toFixed(1)}) * 0.14;
}

float seaDepth(vec2 world) {
    vec2 grid = (world - ${GRID_ORIGIN.toFixed(1)}) / ${CELL_SIZE.toFixed(1)};
    if (any(lessThan(grid, vec2(0.0))) || any(greaterThan(grid, vec2(${(WORLD_EXTENT / CELL_SIZE - 2).toFixed(1)})))) return 60.0;
    vec2 t = fract(grid);
    ivec2 texel = ivec2(floor(grid));
    float near = mix(texelFetch(heightMap, texel, 0).r, texelFetch(heightMap, texel + ivec2(1, 0), 0).r, t.x);
    float far = mix(texelFetch(heightMap, texel + ivec2(0, 1), 0).r, texelFetch(heightMap, texel + ivec2(1, 1), 0).r, t.x);
    return -mix(near, far, t.y);
}

void main() {
    vec3 toEye = cameraPosition - vSurface;
    float range = length(toEye);
    vec3 view = toEye / range;
    vec2 world = vSurface.xz;
    float calm = 1.0 / (1.0 + range / 900.0);
    vec2 slope = waveSlope(world, 61.0, vec2(2.6, 1.1)) * 1.3 + waveSlope(world.yx, 23.0, vec2(-1.2, 2.0)) * 0.9
        + waveSlope(world, 340.0, vec2(3.5, 2.4)) * 1.6;
    slope += waveSlope(world, 7.3, vec2(0.9, -1.4)) * 0.8 * (1.0 - smoothstep(80.0, 450.0, range));
    vec3 normal = normalize(vec3(-slope.x * (0.25 + calm), 1.0, -slope.y * (0.25 + calm)));

    vec3 reflected = reflect(-view, normal);
    reflected.y = abs(reflected.y);
    float fresnel = 0.02 + 0.98 * pow(1.0 - max(dot(view, normal), 0.0), 5.0);
    fresnel = min(fresnel, 0.6);

    float haze = 0.0;
    float ceiling = -1.0;
    #if defined(USE_FOG) && !defined(FOG_EXP2)
        haze = fogFar;
        ceiling = float(int(fogNear + 0.5) / 4) - 1.0;
    #endif
    // Overcast takes the sun off the water; thick haze most of it.
    float overcast = ceiling < 0.0 ? 0.0 : 1.0 - smoothstep(ceiling, ceiling + OVERCAST_DEPTH, cameraPosition.y);
    float dull = max(overcast, haze > 0.0 ? haziness(haze) * 0.8 : 0.0);

    float light = preset == 3 ? 0.12 : preset == 1 ? 1.0 : 0.6;
    light *= 1.0 - 0.3 * dull;
    float depth = min(seaDepth(world), islandDepth(world));
    vec3 body = mix(vec3(0.20, 0.42, 0.42), vec3(0.045, 0.17, 0.27), smoothstep(1.0, 14.0, depth)) * light;
    float patches = texture2D(noiseMap, world / 3900.0 + time * 0.0004).g;
    body *= 0.85 + 0.3 * patches;
    vec3 mirrored = normalize(reflected);
    vec3 above = atmosphereSky(mirrored, preset);
    above = mix(above, veilColour(preset, 0.0, ceiling), skyVeil(mirrored, 0.0, haze, ceiling));
    vec3 color = mix(body, above, fresnel);

    // Glitter widens with distance as unresolved waves act as roughness.
    vec3 sun = SKY_SUN[preset];
    float facing = max(dot(reflected, sun), 0.0);
    float sharpness = mix(60.0, 420.0, calm);
    color += SKY_GLOW[preset] * pow(facing, sharpness) * (preset == 3 ? 1.2 : 0.95) * (1.0 - dull);

    float surf = texture2D(noiseMap, world / 37.0 + vec2(time * 0.012, 0.0)).b;
    float wash = sin(depth * 3.2 - time * 1.3 + surf * 7.0) * 0.5 + 0.5;
    float foam = (1.0 - smoothstep(0.2, 3.6, depth)) * smoothstep(0.45, 0.9, wash * surf * 1.8);
    color = mix(color, vec3(0.86, 0.89, 0.9) * light, foam * (1.0 - smoothstep(2000.0, 9000.0, range)) * 0.8);

    // Display-space output, matching the sky so the horizon has no seam.
    gl_FragColor = vec4(color, 1.0);
    #include <fog_fragment>
}
`;

export interface Sea {
    mesh: Mesh;
    setPreset(index: number): void;
    update(cameraPosition: Vector3, time: number): void;
}

export function createSea(noiseMap: Texture, heightMap: Texture): Sea {
    const material = new ShaderMaterial({
        uniforms: UniformsUtils.merge([
            UniformsLib.fog,
            { preset: { value: 1 }, time: { value: 0 } },
        ]),
        vertexShader: VERTEX,
        fragmentShader: FRAGMENT,
        fog: true,
    });
    material.uniforms.noiseMap = { value: noiseMap };
    material.uniforms.heightMap = { value: heightMap };
    const geometry = new CircleGeometry(59000, 96);
    geometry.rotateX(-Math.PI / 2);
    const mesh = new Mesh(geometry, material);
    mesh.name = "sea";
    mesh.frustumCulled = false;
    // Drawn after the terrain so the depth test skips hidden pixels.
    mesh.renderOrder = 1;
    return {
        mesh,
        setPreset: (index) => {
            material.uniforms.preset.value = index;
        },
        update: (cameraPosition, time) => {
            mesh.position.set(cameraPosition.x, 0, cameraPosition.z);
            material.uniforms.time.value = time % 3600;
        },
    };
}
