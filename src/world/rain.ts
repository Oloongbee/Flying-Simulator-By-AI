/** Rain streaks in a box that travels with the camera; one instanced draw call. */
import {
    DoubleSide,
    Float32BufferAttribute,
    InstancedBufferAttribute,
    InstancedBufferGeometry,
    Mesh,
    ShaderMaterial,
    Vector2,
    Vector3,
} from "three";
import { OVERCAST_DEPTH } from "../core/sky";
import type { SkyConditions, WorldUpdate } from "../core/types";

const DROPS = 5000;
const BOX = new Vector3(36, 24, 36);
/** Metres per second. */
const FALL_SPEED = 8;
/** Seconds of motion one streak covers. */
const SHUTTER = 0.022;
/** Faster than any of the aircraft: a camera jump, not motion. */
const JUMP_SPEED = 320;

const VERTEX = /* glsl */ `
attribute vec3 seed;
uniform vec3 box;
uniform vec3 travel;
uniform vec3 streak;
uniform vec2 viewport;
uniform float ceiling;
varying float vAlpha;
void main() {
    vec3 head = cameraPosition + mod(seed * box + travel - cameraPosition, box) - box * 0.5;
    vec3 point = head - streak * position.y;
    float range = length(head - cameraPosition);
    vec4 clip = projectionMatrix * viewMatrix * vec4(point, 1.0);
    vec4 other = projectionMatrix * viewMatrix * vec4(head - streak * (1.0 - position.y), 1.0);
    // Widen across the streak by a fixed number of pixels.
    vec2 along = (other.xy / max(other.w, 0.1) - clip.xy / max(clip.w, 0.1)) * viewport;
    vec2 across = normalize(vec2(-along.y, along.x) + vec2(1e-5, 0.0));
    float width = max(1.0, viewport.y / 900.0);
    clip.xy += across * position.x * width * 2.0 / viewport * clip.w;
    gl_Position = clip;
    vAlpha = smoothstep(0.8, 3.0, range) * (1.0 - smoothstep(9.0, 18.0, range))
        * step(head.y, ceiling) * step(0.0, head.y);
}
`;

const FRAGMENT = /* glsl */ `
uniform float strength;
uniform vec3 tint;
varying float vAlpha;
void main() {
    gl_FragColor = vec4(tint, vAlpha * strength);
}
`;

export interface Rain {
    mesh: Mesh;
    setSky(sky: SkyConditions): void;
    update(update: WorldUpdate, nightFactor: number): void;
}

function createGeometry(): InstancedBufferGeometry {
    const geometry = new InstancedBufferGeometry();
    // x: side of the streak, y: 0 at the head, 1 at the tail.
    const corners = [-0.5, 0, 0, 0.5, 0, 0, 0.5, 1, 0, -0.5, 1, 0];
    geometry.setAttribute("position", new Float32BufferAttribute(corners, 3));
    geometry.setIndex([0, 1, 2, 0, 2, 3]);
    const seeds = new Float32Array(DROPS * 3);
    for (let i = 0; i < seeds.length; i++) seeds[i] = Math.random();
    geometry.setAttribute("seed", new InstancedBufferAttribute(seeds, 3));
    return geometry;
}

export function createRain(): Rain {
    const geometry = createGeometry();
    const travel = new Vector3();
    const streak = new Vector3(0, -FALL_SPEED * SHUTTER, 0);
    const material = new ShaderMaterial({
        uniforms: {
            box: { value: BOX },
            travel: { value: travel },
            streak: { value: streak },
            viewport: { value: new Vector2(1000, 800) },
            ceiling: { value: 1e6 },
            strength: { value: 0 },
            tint: { value: new Vector3() },
        },
        vertexShader: VERTEX,
        fragmentShader: FRAGMENT,
        transparent: true,
        depthWrite: false,
        side: DoubleSide,
    });
    const mesh = new Mesh(geometry, material);
    mesh.name = "rain";
    mesh.frustumCulled = false;
    mesh.renderOrder = 30;
    mesh.visible = false;
    mesh.onBeforeRender = (renderer) => {
        renderer.getDrawingBufferSize(material.uniforms.viewport.value);
    };

    let rain = 0;
    let lastTime = 0;
    const lastCamera = new Vector3();
    const velocity = new Vector3();
    const measured = new Vector3();
    const wrap = (value: number, size: number): number => value - Math.floor(value / size) * size;

    return {
        mesh,
        setSky(sky) {
            rain = sky.rain;
            geometry.instanceCount = Math.round(DROPS * rain);
            // The drops come out of the layer: none in its upper half or above.
            material.uniforms.ceiling.value =
                sky.ceiling === null ? 1e6 : sky.ceiling + OVERCAST_DEPTH / 2;
            mesh.visible = rain > 0;
        },
        update(update, nightFactor) {
            if (rain <= 0) return;
            const { cameraPosition, groundWind } = update;
            // Simulation time, so that stepping several seconds at once measures correctly.
            const elapsed = Math.abs(update.time - lastTime) || update.delta;
            if (elapsed > 0) {
                measured.subVectors(cameraPosition, lastCamera).divideScalar(elapsed);
                if (measured.length() < JUMP_SPEED) {
                    velocity.lerp(measured, Math.min(1, elapsed * 12));
                }
                lastCamera.copy(cameraPosition);
                lastTime = update.time;
            }
            travel.x = wrap(travel.x + groundWind.x * update.delta, BOX.x);
            travel.y = wrap(travel.y - FALL_SPEED * update.delta, BOX.y);
            travel.z = wrap(travel.z + groundWind.z * update.delta, BOX.z);
            streak.set(groundWind.x, -FALL_SPEED, groundWind.z).sub(velocity);
            streak.multiplyScalar(SHUTTER);
            const light = 0.82 - 0.55 * nightFactor;
            material.uniforms.tint.value.set(light * 0.95, light, light * 1.06);
            // Thinner at speed, where long streaks cover much more of the picture.
            const calm = 1 / (1 + velocity.length() / 90);
            material.uniforms.strength.value = (0.22 + 0.16 * calm) * (1 - 0.35 * nightFactor);
        },
    };
}
