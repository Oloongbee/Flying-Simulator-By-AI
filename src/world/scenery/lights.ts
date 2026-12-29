/** Aerodrome and obstruction lights as point sprites with a minimum size in pixels, plus PAPI. */
import {
    AdditiveBlending,
    BufferGeometry,
    Color,
    DynamicDrawUsage,
    Float32BufferAttribute,
    Group,
    Points,
    ShaderMaterial,
    UniformsLib,
    UniformsUtils,
    Vector2,
    Vector3,
} from "three";
import type { LightingState } from "../../core/types";
import { AIRFIELDS, toWorld, type Airfield } from "./airfield";

const vertexShader = /* glsl */ `
#include <common>
#include <fog_pars_vertex>
attribute vec3 frontColor;
attribute vec3 backColor;
attribute vec3 facing;
attribute vec4 shape; // metres, minimum pixels, daytime brightness, blink period
uniform float night;
uniform float boost; // daytime poor visibility: lamps turned up
uniform float time;
uniform float viewportHeight;
varying vec3 lightColor;
varying float strength;
void main() {
    vec3 transformed = position;
    vec4 worldPosition = modelMatrix * vec4(transformed, 1.0);
    vec4 mvPosition = viewMatrix * worldPosition;
    float range = length(mvPosition.xyz);
    bool front = dot(facing, facing) < 0.5 || dot(cameraPosition - worldPosition.xyz, facing) > 0.0;
    lightColor = front ? frontColor : backColor;
    float lit = max(night, boost);
    strength = mix(shape.z, 1.0, lit);
    // The unlit back of a lamp would show as a black dot once the lamps are turned up.
    if (boost > 0.0 && dot(lightColor, vec3(1.0)) < 0.01) {
        strength = 0.0;
    }
    if (shape.w > 0.0) {
        strength *= step(fract(time / shape.w), 0.25);
    }
    float projected = shape.x * projectionMatrix[1][1] * viewportHeight * 0.5 / max(range, 1.0);
    float size = max(projected, shape.y * mix(0.75, 1.0, lit) * viewportHeight / 1000.0);
    gl_PointSize = min(size * (1.0 + night), 40.0);
    // Pull towards the eye so the ground below does not cut the sprite in half.
    mvPosition.xyz *= 1.0 - min(0.02, 1.5 / max(range, 1.0) + 0.004);
    gl_Position = projectionMatrix * mvPosition;
    #include <fog_vertex>
}
`;

const fragmentShader = /* glsl */ `
#define FOG_LIGHT
#include <common>
#include <fog_pars_fragment>
uniform float night;
varying vec3 lightColor;
varying float strength;
void main() {
    float radius = length(gl_PointCoord - 0.5) * 2.0;
    float core = 1.0 - smoothstep(0.35, mix(0.9, 0.5, night), radius);
    float glow = night * pow(max(0.0, 1.0 - radius), 2.0) * 0.6;
    float alpha = (core + glow) * strength;
    if (alpha < 0.02) discard;
    gl_FragColor = vec4(lightColor * (1.0 + night * core * 0.6), min(alpha, 1.0));
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
    #include <fog_fragment>
}
`;

export interface LightSpec {
    position: Vector3;
    color: number;
    backColor?: number;
    /** World direction from which `color` is seen; omni when absent. */
    facing?: Vector3;
    size: number;
    minPixels: number;
    day: number;
    blink?: number;
}

export function createLightPoints(specs: LightSpec[], additive: boolean): Points {
    const positions: number[] = [];
    const front: number[] = [];
    const back: number[] = [];
    const facing: number[] = [];
    const shape: number[] = [];
    const color = new Color();
    for (const spec of specs) {
        positions.push(...spec.position.toArray());
        front.push(...color.set(spec.color).toArray());
        back.push(...color.set(spec.backColor ?? spec.color).toArray());
        facing.push(...(spec.facing?.toArray() ?? [0, 0, 0]));
        shape.push(spec.size, spec.minPixels, spec.day, spec.blink ?? 0);
    }
    const geometry = new BufferGeometry();
    geometry.setAttribute("position", new Float32BufferAttribute(positions, 3));
    geometry.setAttribute("frontColor", new Float32BufferAttribute(front, 3));
    geometry.setAttribute("backColor", new Float32BufferAttribute(back, 3));
    geometry.setAttribute("facing", new Float32BufferAttribute(facing, 3));
    geometry.setAttribute("shape", new Float32BufferAttribute(shape, 4));
    const material = new ShaderMaterial({
        uniforms: {
            ...UniformsUtils.clone(UniformsLib.fog),
            night: { value: 0 },
            boost: { value: 0 },
            time: { value: 0 },
            viewportHeight: { value: 1000 },
        },
        vertexShader,
        fragmentShader,
        fog: true,
        transparent: true,
        depthWrite: false,
    });
    if (additive) {
        material.blending = AdditiveBlending;
    }
    const points = new Points(geometry, material);
    points.renderOrder = 20;
    const viewport = new Vector2();
    points.onBeforeRender = (renderer) => {
        renderer.getDrawingBufferSize(viewport);
        material.uniforms.viewportHeight.value = viewport.y;
    };
    return points;
}

export function updateLightPoints(points: Points, night: number, time: number): void {
    const { uniforms } = points.material as ShaderMaterial;
    uniforms.night.value = night;
    uniforms.time.value = time;
}

export function setLightBoost(points: Points, boost: number): void {
    (points.material as ShaderMaterial).uniforms.boost.value = boost;
}

export interface PapiSpec {
    position: Vector3;
    facing: Vector3;
    /** Degrees above which the unit shows white. */
    transition: number;
}

interface PapiUnit extends PapiSpec {
    index: number;
}

function airportLights(field: Airfield, lights: LightSpec[], papi: PapiUnit[]): void {
    const { runwayLength, runwayWidth, elevation } = field.airport;
    const half = runwayLength / 2;
    const at = (u: number, v: number, height = 0.45) => {
        const point = toWorld(field, u, v);
        return new Vector3(point.east, elevation + height, point.south);
    };
    const along = new Vector3(field.forwardEast, 0, field.forwardSouth);
    const edge = { size: 0.5, minPixels: 2.2, day: 0.25 };
    for (let u = -half; u <= half + 1; u += runwayLength / Math.round(runwayLength / 60)) {
        for (const v of [-1, 1]) {
            lights.push({ position: at(u, v * (runwayWidth / 2 + 1)), color: 0xfff0cc, ...edge });
        }
    }
    [1, -1].forEach((direction) => {
        const outward = along.clone().multiplyScalar(-direction);
        const threshold = -direction * half;
        for (let v = -runwayWidth / 2; v <= runwayWidth / 2 + 0.1; v += runwayWidth / 8) {
            lights.push({
                position: at(threshold - direction * 1.5, v),
                color: 0x20ff70,
                backColor: 0xff2414,
                facing: outward,
                size: 0.6,
                minPixels: 2.6,
                day: 0.35,
            });
        }
        for (let distance = 30; distance <= 300; distance += 30) {
            const offsets = distance === 150 ? [-9, -6, -3, 0, 3, 6, 9] : [-1.5, 0, 1.5];
            for (const v of offsets) {
                lights.push({
                    position: at(threshold - direction * distance, v, 0.7),
                    color: 0xfff4da,
                    backColor: 0x000000,
                    facing: outward,
                    size: 0.6,
                    minPixels: 2.2,
                    day: 0.2,
                });
            }
        }
        // Left of the landing pilot; the unit next to the runway has the steepest setting.
        [3.5, 3.17, 2.83, 2.5].forEach((transition, unit) => {
            const v = -direction * (runwayWidth / 2 + 12 + unit * 7);
            const position = at(threshold + direction * 300, v, 0.8);
            papi.push({ index: papi.length, position, facing: outward, transition });
        });
    });
    for (const area of [...field.taxiways, field.apron]) {
        const alongU = area.uMax - area.uMin > area.vMax - area.vMin;
        const length = alongU ? area.uMax - area.uMin : area.vMax - area.vMin;
        const steps = Math.max(1, Math.round(length / 40));
        for (let step = 0; step <= steps; step++) {
            const t = step / steps;
            for (const sideIndex of [0, 1]) {
                const u = alongU
                    ? area.uMin + length * t
                    : [area.uMin - 0.7, area.uMax + 0.7][sideIndex];
                const v = alongU
                    ? [area.vMin - 0.7, area.vMax + 0.7][sideIndex]
                    : area.vMin + length * t;
                const nearRunway = Math.abs(v) < runwayWidth / 2 + 4;
                if (!nearRunway) {
                    const blue = { color: 0x2458ff, size: 0.35, minPixels: 1.7, day: 0.12 };
                    lights.push({ position: at(u, v, 0.35), ...blue });
                }
            }
        }
    }
}

export function createAirportLights(extraLights: LightSpec[], extraPapi: PapiSpec[] = []) {
    const lights: LightSpec[] = [...extraLights];
    const units: PapiUnit[] = extraPapi.map((unit, index) => ({ ...unit, index }));
    for (const field of AIRFIELDS) {
        airportLights(field, lights, units);
    }
    const group = new Group();
    const fixed = createLightPoints(lights, false);
    const papi = createLightPoints(
        units.map((unit) => ({
            position: unit.position,
            color: 0xffffff,
            size: 1.3,
            minPixels: 4.2,
            day: 1,
        })),
        false
    );
    group.add(fixed, papi);
    const colorNames = ["frontColor", "backColor"].map((name) => {
        const attribute = papi.geometry.getAttribute(name) as Float32BufferAttribute;
        attribute.setUsage(DynamicDrawUsage);
        return attribute;
    });
    const white = new Color(0xfff6e8);
    const red = new Color(0xff1606);
    const dark = new Color(0x1a1a1a);
    const offset = new Vector3();

    return {
        group,
        setBoost(boost: number): void {
            setLightBoost(fixed, boost);
            setLightBoost(papi, boost);
        },
        /** Colour follows the true elevation angle from each unit to the camera. */
        update(camera: Vector3, lighting: LightingState, time: number): void {
            updateLightPoints(fixed, lighting.nightFactor, time);
            updateLightPoints(papi, lighting.nightFactor, time);
            for (const unit of units) {
                offset.subVectors(camera, unit.position);
                const angle =
                    (Math.atan2(offset.y, Math.hypot(offset.x, offset.z)) * 180) / Math.PI;
                const visible = offset.dot(unit.facing) > 0;
                const color = !visible ? dark : angle > unit.transition ? white : red;
                for (const attribute of colorNames) {
                    attribute.setXYZ(unit.index, color.r, color.g, color.b);
                }
            }
            for (const attribute of colorNames) {
                attribute.needsUpdate = true;
            }
        },
        papiBases: units.map((unit) => ({ position: unit.position, facing: unit.facing })),
    };
}
