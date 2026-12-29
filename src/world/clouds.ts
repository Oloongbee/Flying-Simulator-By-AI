/** Fair-weather cumulus as sorted, instanced, sun-lit billboards. */
import {
    DynamicDrawUsage,
    InstancedBufferAttribute,
    InstancedBufferGeometry,
    Mesh,
    PlaneGeometry,
    ShaderMaterial,
    UniformsLib,
    UniformsUtils,
    Vector3,
} from "three";
import type { TimeOfDay } from "../core/types";
import { ANCHOR_AREA, anchoredClouds } from "./clouds-anchors";
import { createCloudAtlas } from "./clouds-atlas";
import { CLOUD_BASE, cloudDensity, createCloudField, wrap } from "./clouds-field";
import { presetColor, SKY_PRESETS, sunDirectionOf } from "./sky-presets";

const VERTEX = /* glsl */ `
#include <fog_pars_vertex>
attribute vec4 placement;
attribute vec4 shading;
uniform vec3 slide;
varying vec2 vAtlas;
varying vec3 vPoint;
varying vec3 vNormalHint;
varying vec2 vCorner;
varying float vFade;
void main() {
    vec3 centre = placement.xyz + slide;
    float size = placement.w;
    vec3 toEye = cameraPosition - centre;
    float range = length(toEye);
    // World-up aligned so clouds do not roll with the aircraft.
    vec3 side = normalize(cross(vec3(0.0, 1.0, 0.0), toEye) + vec3(1e-4, 0.0, 0.0));
    vec3 rise = normalize(cross(toEye, side));
    vec3 point = centre + (side * position.x + rise * position.y) * size * 2.0;
    float variant = shading.w;
    vAtlas = (uv + vec2(mod(variant, 2.0), floor(variant / 2.0))) * 0.5;
    vCorner = position.xy * 2.0;
    vPoint = point;
    vNormalHint = shading.xyz + (side * position.x + rise * position.y) * 0.9;
    vFade = smoothstep(size * 0.2, size * 1.1, range) * (1.0 - smoothstep(19000.0, 25500.0, length(toEye.xz)));
    vec4 mvPosition = viewMatrix * vec4(point, 1.0);
    gl_Position = projectionMatrix * mvPosition;
    #include <fog_vertex>
}
`;

const FRAGMENT = /* glsl */ `
#include <fog_pars_fragment>
uniform sampler2D atlas;
uniform vec3 sunDirection;
uniform vec3 litColor;
uniform vec3 shadeColor;
varying vec2 vAtlas;
varying vec3 vPoint;
varying vec3 vNormalHint;
varying vec2 vCorner;
varying float vFade;
void main() {
    vec4 puff = texture2D(atlas, vAtlas);
    float base = smoothstep(${(CLOUD_BASE - 35).toFixed(1)}, ${(CLOUD_BASE + 70).toFixed(1)}, vPoint.y + (puff.r - 0.8) * 130.0);
    float alpha = puff.a * vFade * base * 0.93;
    if (alpha < 0.008) discard;
    vec3 normal = normalize(vNormalHint + vec3(0.0, 0.15, 0.0));
    float sunlit = smoothstep(-0.55, 0.85, dot(normal, sunDirection));
    float crown = smoothstep(${CLOUD_BASE.toFixed(1)}, ${(CLOUD_BASE + 420).toFixed(1)}, vPoint.y);
    float light = clamp(sunlit * 0.65 + crown * 0.55 + (puff.r - 0.8) * 0.8 - 0.1, 0.0, 1.0);
    vec3 color = mix(shadeColor, litColor, light);
    // Thin edges glow when looking towards the sun.
    float towards = max(dot(normalize(vPoint - cameraPosition), sunDirection), 0.0);
    color += litColor * pow(towards, 8.0) * (1.0 - puff.a) * 0.45;
    gl_FragColor = vec4(color, alpha);
    #include <fog_fragment>
}
`;

export interface Clouds {
    mesh: Mesh;
    setTimeOfDay(timeOfDay: TimeOfDay): void;
    update(cameraPosition: Vector3, delta: number, wind: Vector3): void;
    densityAt(position: Vector3): number;
}

export function createClouds(): Clouds {
    const clusters = createCloudField();
    // Room for the clouds over the thermals.
    const total = clusters.reduce((sum, cluster) => sum + cluster.puffs.length, 0) + 800;
    const source = new PlaneGeometry(1, 1);
    const geometry = new InstancedBufferGeometry();
    geometry.index = source.index;
    geometry.setAttribute("position", source.getAttribute("position"));
    geometry.setAttribute("uv", source.getAttribute("uv"));
    const placement = new InstancedBufferAttribute(new Float32Array(total * 4), 4);
    const shading = new InstancedBufferAttribute(new Float32Array(total * 4), 4);
    placement.setUsage(DynamicDrawUsage);
    shading.setUsage(DynamicDrawUsage);
    geometry.setAttribute("placement", placement);
    geometry.setAttribute("shading", shading);

    const material = new ShaderMaterial({
        uniforms: UniformsUtils.merge([UniformsLib.fog]),
        vertexShader: VERTEX,
        fragmentShader: FRAGMENT,
        transparent: true,
        depthWrite: false,
        fog: true,
    });
    material.uniforms.atlas = { value: createCloudAtlas() };
    material.uniforms.slide = { value: new Vector3() };
    material.uniforms.sunDirection = { value: new Vector3() };
    material.uniforms.litColor = { value: presetColor(SKY_PRESETS.noon.cloudLit) };
    material.uniforms.shadeColor = { value: presetColor(SKY_PRESETS.noon.cloudShade) };

    const mesh = new Mesh(geometry, material);
    mesh.name = "clouds";
    mesh.frustumCulled = false;
    mesh.renderOrder = 10;

    const drift = new Vector3();
    const sortedDrift = new Vector3();
    const still = new Vector3();
    const sortedAt = new Vector3(Infinity, 0, 0);
    const distances = new Float32Array(total);
    const order = Array.from({ length: total }, (_, index) => index);
    const centres = new Float32Array(total * 4);
    const hints = new Float32Array(total * 4);
    let frames = 0;

    function sort(camera: Vector3): void {
        let count = 0;
        const anchors = anchoredClouds();
        const add = (cluster: (typeof clusters)[number], east: number, south: number) => {
            for (const puff of cluster.puffs) {
                const x = east + puff.x;
                const y = CLOUD_BASE + puff.y;
                const z = south + puff.z;
                centres.set([x, y, z, puff.size], count * 4);
                const up = puff.y / cluster.height - 0.35;
                const length =
                    Math.hypot(puff.x / cluster.radius, up, puff.z / cluster.radius) || 1;
                hints.set(
                    [
                        puff.x / cluster.radius / length,
                        up / length,
                        puff.z / cluster.radius / length,
                        puff.variant,
                    ],
                    count * 4
                );
                distances[count] = (x - camera.x) ** 2 + (y - camera.y) ** 2 + (z - camera.z) ** 2;
                count++;
            }
        };
        for (const cluster of clusters) {
            const east = camera.x + wrap(cluster.east + drift.x - camera.x);
            const south = camera.z + wrap(cluster.south + drift.z - camera.z);
            if (!anchors || Math.hypot(east, south) > ANCHOR_AREA) add(cluster, east, south);
        }
        for (const cluster of anchors ?? []) add(cluster, cluster.east, cluster.south);
        distances.fill(Infinity, count);
        order.sort((a, b) => distances[b] - distances[a]);
        // Puffs beyond the fade range are skipped altogether.
        let visible = 0;
        for (const index of order) {
            if (index >= count || distances[index] > 27000 * 27000) continue;
            placement.array.set(centres.subarray(index * 4, index * 4 + 4), visible * 4);
            shading.array.set(hints.subarray(index * 4, index * 4 + 4), visible * 4);
            visible++;
        }
        geometry.instanceCount = visible;
        placement.needsUpdate = true;
        shading.needsUpdate = true;
        sortedDrift.copy(drift);
        sortedAt.copy(camera);
    }

    const setTimeOfDay = (timeOfDay: TimeOfDay): void => {
        const preset = SKY_PRESETS[timeOfDay];
        material.uniforms.litColor.value.copy(presetColor(preset.cloudLit));
        material.uniforms.shadeColor.value.copy(presetColor(preset.cloudShade));
        sunDirectionOf(preset, material.uniforms.sunDirection.value);
    };

    return {
        mesh,
        setTimeOfDay,
        update(cameraPosition, delta, wind) {
            // Wind aloft is stronger than near the ground.
            drift.x += wind.x * delta * 1.4;
            drift.z += wind.z * delta * 1.4;
            if (frames++ % 12 === 0 || sortedAt.distanceTo(cameraPosition) > 150) {
                sort(cameraPosition);
            }
            material.uniforms.slide.value.subVectors(drift, sortedDrift).setY(0);
        },
        densityAt: ({ x, y, z }) => {
            const anchors = anchoredClouds();
            if (anchors && Math.hypot(x, z) < ANCHOR_AREA) {
                return cloudDensity(anchors, still, x, y, z);
            }
            return cloudDensity(clusters, drift, x, y, z);
        },
    };
}
