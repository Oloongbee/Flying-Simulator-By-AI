// Slender wing with ailerons, air brake plates and a cheap bending under load.
import {
    BoxGeometry,
    Float32BufferAttribute,
    Group,
    Mesh,
    Vector3,
    type BufferAttribute,
    type BufferGeometry,
    type Material,
} from "three";
import { surface, type SurfaceStation } from "../exterior/airfoil.ts";
import { mergedMesh, rod } from "../exterior/geometry.ts";
import { hinge, type Hinge } from "../exterior/hinge.ts";
import type { Materials } from "./materials.ts";

const SHAPE = { thickness: 0.15, camber: 0.028, up: new Vector3(0, 1, 0) };
const DIHEDRAL = Math.tan((4 * Math.PI) / 180);
const ROOT_X = 0.33;
const TIP_X = 8.3;
const AILERON = { inner: 4.4, outer: 8.0, cut: 0.73 };
const BRAKE = { inner: 2.0, outer: 3.3, fraction: 0.5, height: 0.17 };

/** x, leading edge z, chord. */
const PLAN: [number, number, number][] = [
    [0, -0.5, 1.5],
    [1.8, -0.47, 1.42],
    [4.4, -0.39, 1.16],
    [6.6, -0.31, 0.88],
    [8.0, -0.25, 0.68],
    [TIP_X, -0.22, 0.6],
];

function station(x: number): SurfaceStation {
    const span = Math.abs(x);
    let i = 0;
    while (i < PLAN.length - 2 && span > PLAN[i + 1][0]) i++;
    const [from, to] = [PLAN[i], PLAN[i + 1]];
    const t = (span - from[0]) / (to[0] - from[0]);
    return {
        leadingEdge: new Vector3(x, 0.25 + DIHEDRAL * span, from[1] + (to[1] - from[1]) * t),
        chord: from[2] + (to[2] - from[2]) * t,
    };
}

function chordPoint(x: number, fraction: number): Vector3 {
    const at = station(x);
    return at.leadingEdge.add(new Vector3(0, 0.02 * at.chord, fraction * at.chord));
}

/** Upper surface height near mid chord, where the brake plates come out. */
function deckY(x: number): number {
    const at = station(x);
    return at.leadingEdge.y + at.chord * 0.095;
}

/** Deflection shape of a cantilever: 0 at the root, 1 at the tip. */
function bendShape(x: number): number {
    const s = Math.min(1.03, Math.max(0, (Math.abs(x) - ROOT_X) / (8.5 - ROOT_X)));
    return (s * s * (6 - 4 * s + s * s)) / 3;
}

interface Flexible {
    position: BufferAttribute;
    base: Float32Array;
    /** Bend per metre of tip deflection, per vertex. */
    weight: Float32Array;
    /** Travel with the air brakes, per vertex. */
    rise: Float32Array | null;
}

function flexible(mesh: Mesh, offsetX = 0): Flexible {
    const geometry: BufferGeometry = mesh.geometry;
    const position = geometry.getAttribute("position") as BufferAttribute;
    const count = position.count;
    mesh.frustumCulled = false;
    return {
        position,
        base: Float32Array.from({ length: count }, (_, i) => position.getY(i)),
        weight: Float32Array.from({ length: count }, (_, i) =>
            bendShape(position.getX(i) + offsetX)
        ),
        rise: (geometry.getAttribute("rise")?.array as Float32Array | undefined) ?? null,
    };
}

/** Two thin plates per side, sunk in the wing; `rise` marks the vertices that travel up. */
function brakePlates(): BufferGeometry[] {
    const plates: BufferGeometry[] = [];
    for (const side of [-1, 1]) {
        for (const [shift, height] of [
            [0, BRAKE.height],
            [0.07, BRAKE.height * 0.75],
        ]) {
            const width = BRAKE.outer - BRAKE.inner;
            const plate = new BoxGeometry(width, 0.012, 0.014, 6).toNonIndexed();
            const position = plate.getAttribute("position");
            const rise = new Float32Array(position.count);
            for (let i = 0; i < position.count; i++) {
                const x = side * (BRAKE.inner + width / 2 + position.getX(i));
                const upper = position.getY(i) > 0;
                const at = station(x);
                const z = at.leadingEdge.z + BRAKE.fraction * at.chord + shift + position.getZ(i);
                // Retracted the plate hides just below the skin.
                position.setXYZ(i, x, deckY(x) - 0.03 + (upper ? 0.006 : -0.006), z);
                rise[i] = upper ? height + 0.02 : 0;
            }
            plate.setAttribute("rise", new Float32BufferAttribute(rise, 1));
            plate.computeVertexNormals();
            plates.push(plate);
        }
    }
    return plates;
}

export interface Wing {
    group: Group;
    /** Left, right. */
    ailerons: [Hinge, Hinge];
    /** `tip`: upward deflection of the tips in metres; `brake`: 0 … 1. */
    shape(tip: number, brake: number): void;
}

export function buildWing(materials: Materials): Wing {
    const group = new Group();
    const skin: BufferGeometry[] = [];
    const marks: BufferGeometry[] = [];
    const skids: BufferGeometry[] = [];
    const ailerons: Hinge[] = [];
    const panel = (side: number, xs: number[], from = 0, to = 1) =>
        surface(
            xs.map((x) => station(x * side)),
            SHAPE,
            from,
            to
        );
    const range = (from: number, to: number) => {
        const count = Math.ceil((to - from) / 0.45);
        return Array.from({ length: count + 1 }, (_, i) => from + ((to - from) * i) / count);
    };
    for (const side of [-1, 1]) {
        skin.push(panel(side, range(ROOT_X, AILERON.inner)));
        skin.push(panel(side, range(AILERON.inner, AILERON.outer), 0, AILERON.cut));
        skin.push(panel(side, range(AILERON.outer, TIP_X)));

        // Tip turned down, ending in a small skid.
        const tip = [0, 0.09, 0.16, 0.2].map((offset, i) => {
            const at = station(side * TIP_X);
            const shrink = [1, 0.85, 0.62, 0.35][i];
            at.leadingEdge.x += side * offset;
            at.leadingEdge.y += offset * DIHEDRAL - [0, 0.025, 0.09, 0.17][i];
            at.leadingEdge.z += at.chord * (1 - shrink) * 0.75;
            at.chord *= shrink;
            return at;
        });
        marks.push(surface(tip, { ...SHAPE, thickness: 0.11 }));
        const y = station(TIP_X).leadingEdge.y - 0.14;
        skids.push(
            rod(new Vector3(side * 8.49, y, 0.04), new Vector3(side * 8.49, y - 0.02, 0.24), 0.018)
        );

        const ends = [AILERON.inner, AILERON.outer].map((x) => chordPoint(side * x, AILERON.cut));
        if (side < 0) ends.reverse();
        const aileron = hinge(
            panel(side, range(AILERON.inner + 0.03, AILERON.outer - 0.03), AILERON.cut + 0.005, 1),
            materials.white,
            ends[0],
            ends[1]
        );
        ailerons.push(aileron);
        group.add(aileron.group);
    }
    const fixed = [
        mergedMesh(skin, materials.white),
        mergedMesh(marks, materials.red),
        mergedMesh(skids, materials.dark),
    ];
    const plates = mergedMeshWithRise(brakePlates(), materials.metal);
    group.add(...fixed, plates);

    const flexed = [...fixed, plates].map((mesh) => flexible(mesh));
    for (const aileron of ailerons) {
        flexed.push(flexible(aileron.group.children[0] as Mesh, aileron.group.position.x));
    }
    let shownTip = 0;
    let shownBrake = -1;

    return {
        group,
        ailerons: [ailerons[0], ailerons[1]],
        shape(tip, brake) {
            if (Math.abs(tip - shownTip) < 0.004 && Math.abs(brake - shownBrake) < 0.004) return;
            shownTip = tip;
            shownBrake = brake;
            plates.visible = brake > 0.01;
            for (let k = 0; k < flexed.length; k++) {
                const { position, base, weight, rise } = flexed[k];
                for (let i = 0; i < base.length; i++) {
                    const travel = rise ? rise[i] * brake : 0;
                    position.setY(i, base[i] + tip * weight[i] + travel);
                }
                position.needsUpdate = true;
            }
        },
    };
}

function mergedMeshWithRise(parts: BufferGeometry[], material: Material): Mesh {
    const mesh = mergedMesh(parts, material);
    mesh.castShadow = false;
    return mesh;
}
