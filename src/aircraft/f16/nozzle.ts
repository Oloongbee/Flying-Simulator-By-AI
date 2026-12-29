/** Variable nozzle petals, afterburner flame with shock diamonds and its glow. */
import {
    AdditiveBlending,
    BufferAttribute,
    CylinderGeometry,
    DoubleSide,
    Group,
    Mesh,
    MeshBasicMaterial,
    OctahedronGeometry,
    Sprite,
    SpriteMaterial,
    Vector3,
    type Bone,
    type BufferGeometry,
} from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { AIRCRAFT_SPECS } from "../../core/aircraft-specs";
import type { AircraftState, ControlInputs } from "../../core/types";
import { loft } from "../exterior/geometry";
import { glowTexture } from "../exterior/textures";
import type { Rig } from "../airliner/rig";
import type { Materials } from "./paint";

const PETALS = 14;
const HINGE_Z = 5.3;
const RADIUS = 0.56;
const LENGTH = 0.6;

export function buildNozzle(rig: Rig, materials: Materials) {
    const petals: { bone: Bone; axis: Vector3 }[] = [];
    for (let i = 0; i < PETALS; i++) {
        const angle = (i / PETALS) * Math.PI * 2;
        const radial = (turn: number, radius: number, z: number) =>
            new Vector3(Math.sin(turn) * radius, Math.cos(turn) * radius, z);
        const bone = rig.bone(radial(angle, RADIUS, HINGE_Z));
        const half = (Math.PI / PETALS) * 0.96;
        const ring = (z: number, radius: number, spread: number) => [
            radial(angle - spread, radius, z),
            radial(angle, radius + 0.012, z),
            radial(angle + spread, radius, z),
            radial(angle, radius - 0.02, z),
            radial(angle - spread, radius, z),
        ];
        rig.add(
            loft([ring(HINGE_Z, RADIUS, half), ring(HINGE_Z + LENGTH, RADIUS - 0.03, half)]),
            materials.metal,
            bone
        );
        petals.push({ bone, axis: new Vector3(Math.cos(angle), -Math.sin(angle), 0) });
    }
    return (opening: number) => {
        // 0 closed to the military power throat, 1 wide open.
        const angle = 0.3 - 0.34 * opening;
        for (const { bone, axis } of petals) bone.quaternion.setFromAxisAngle(axis, angle);
    };
}

/** Vertex brightness fades along +z so that the additive flame has a soft end. */
function faded(geometry: BufferGeometry, color: number[], from: number, to: number) {
    const position = geometry.getAttribute("position");
    const colors = new Float32Array(position.count * 3);
    for (let i = 0; i < position.count; i++) {
        const fade = Math.max(0, 1 - (position.getZ(i) - from) / (to - from)) ** 1.3;
        for (let c = 0; c < 3; c++) colors[i * 3 + c] = color[c] * fade;
    }
    geometry.setAttribute("color", new BufferAttribute(colors, 3));
    return geometry;
}

const cone = (near: number, far: number, length: number) =>
    new CylinderGeometry(far, near, length, 24, 8, true)
        .rotateX(Math.PI / 2)
        .translate(0, 0, length / 2);

export function buildFlame() {
    const group = new Group();
    group.position.set(0, 0, 5.75);
    const material = new MeshBasicMaterial({
        vertexColors: true,
        transparent: true,
        blending: AdditiveBlending,
        depthWrite: false,
        side: DoubleSide,
        toneMapped: false,
    });
    const diamonds = [0.55, 1.15, 1.75, 2.35, 2.9].map((z, i) => {
        const size = 0.27 * (1 - i * 0.12);
        const gem = new OctahedronGeometry(1, 1).scale(size, size, size * 0.8).translate(0, 0, z);
        return faded(gem, [1, 0.75, 0.55], -1, 3.8);
    });
    const plume = mergeGeometries([
        faded(cone(0.44, 0.2, 4.6).toNonIndexed(), [0.3, 0.12, 0.05], 0, 4.6),
        faded(cone(0.3, 0.1, 3.2).toNonIndexed(), [0.14, 0.15, 0.42], 0, 3.2),
        ...diamonds,
    ]);
    const flame = new Mesh(plume, material);
    flame.frustumCulled = false;
    const glow = new Sprite(
        new SpriteMaterial({
            map: glowTexture(),
            color: 0xff8a35,
            blending: AdditiveBlending,
            depthWrite: false,
            transparent: true,
            opacity: 0.8,
        })
    );
    glow.position.z = 0.1;
    group.add(flame, glow);
    group.visible = false;

    const threshold = AIRCRAFT_SPECS.f16.afterburner ?? 1;
    let strength = 0;
    let clock = 0;
    return {
        group,
        materials: [material, glow.material],
        update(state: AircraftState, controls: ControlInputs, delta: number) {
            const lit =
                state.engine.running &&
                controls.throttle > threshold &&
                state.engine.powerFraction > 0.75;
            const target = lit
                ? 0.55 + 0.45 * Math.min(1, (controls.throttle - threshold) / (1 - threshold))
                : 0;
            strength += (target - strength) * Math.min(1, delta * 6);
            group.visible = strength > 0.03;
            if (!group.visible) return;
            clock += delta;
            const flicker = 1 + 0.06 * Math.sin(clock * 61) + 0.04 * Math.sin(clock * 143);
            flame.scale.set(flicker, flicker, strength * (2 - flicker));
            material.opacity = strength;
            glow.scale.setScalar(2.1 * strength * flicker);
        },
    };
}
