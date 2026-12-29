/** Doors, lavatories, galleys and partitions at both ends of the cabin. */
import { PlaneGeometry } from "three";
import { box, type StaticBatch, type Triple } from "../../cockpit/geometry";
import { panelQuad } from "../../flightdeck/shell";
import {
    AFT,
    AFT_BLOCK,
    ceilingAt,
    DOORS,
    FLOOR,
    FORWARD_BLOCK,
    PARTITIONS,
    wallAt,
} from "./layout";
import { wallPatch, windowFrame } from "./lining";
import type { CabinMaterials } from "./materials";

interface Block {
    front: number;
    aft: number;
    inner: number;
}

function addDoors(batch: StaticBatch, materials: CabinMaterials): void {
    for (const z of DOORS) {
        for (const side of [-1, 1]) {
            const span: [number, number] = [z - 0.42, z + 0.42];
            const levels = [FLOOR + 0.02, 0.5, 1.0, 1.45, 1.8];
            for (let i = 0; i + 1 < levels.length; i++) {
                const range: [number, number] = [levels[i], levels[i + 1]];
                batch.add(wallPatch(side, span, range, 0.05), materials.bin);
                for (const edge of span) {
                    const strip: [number, number] = [edge - 0.02, edge + 0.02];
                    batch.add(wallPatch(side, strip, range, 0.055), materials.trim);
                }
            }
            const turn = Math.atan2(wallAt(z - 0.3, 1.2) - wallAt(z + 0.3, 1.2), 0.6) * side;
            // Fittings follow the flat panel between two levels of the curved door.
            const at = (y: number, inset: number, along = 0): Triple => {
                const upper = levels.findIndex((level) => level >= y);
                const [low, high] = [levels[upper - 1], levels[upper]];
                const part = (y - low) / (high - low);
                const [a, b] = [wallAt(z + along, low), wallAt(z + along, high)];
                return [side * (a + (b - a) * part - inset), y, z + along];
            };
            const lean = side * Math.atan2(wallAt(z, 1.0) - wallAt(z, 1.45), 0.45);
            // Slide pack, operating handle and viewing window.
            batch.add(box(0.16, 0.3, 0.7, 0.05), materials.bin, at(0.28, 0.13), [0, turn, 0]);
            batch.add(box(0.05, 0.06, 0.34, 0.02), materials.steel, at(1.05, 0.08, 0.05), [
                0,
                turn,
                lean,
            ]);
            batch.add(windowFrame(0.17, 0.2), materials.frame, at(1.24, 0.06), [0, turn, lean]);
            batch.add(box(0.012, 0.18, 0.15, 0.004), materials.dark, at(1.24, 0.06), [
                0,
                turn,
                lean,
            ]);
            const sign = new PlaneGeometry(0.34, 0.085).rotateY((-side * Math.PI) / 2 + turn);
            batch.add(sign, materials.exit, [side * (wallAt(z, 1.91) - 0.05), 1.865, z]);
        }
    }
}

/** Lavatory: a plain cabinet whose door faces the aisle. */
function addLavatory(
    batch: StaticBatch,
    materials: CabinMaterials,
    side: number,
    { front, aft, inner }: Block
): void {
    const z = (front + aft) / 2;
    const outer = 1.6;
    const top = ceilingAt(front);
    const middle = (top + FLOOR) / 2;
    batch.add(box(outer - inner, top - FLOOR, aft - front), materials.unit, [
        (side * (outer + inner)) / 2,
        middle,
        z,
    ]);
    const face = side * (inner - 0.008);
    batch.add(box(0.012, 1.74, 0.62, 0.005), materials.bin, [face, FLOOR + 0.9, z]);
    batch.add(box(0.03, 0.05, 0.12, 0.01), materials.steel, [face, FLOOR + 0.98, z + 0.22]);
    const sign = new PlaneGeometry(0.24, 0.06).rotateY((-side * Math.PI) / 2);
    batch.add(sign, materials.lavatory, [side * (inner - 0.02), FLOOR + 1.6, z]);
}

/** One galley bay: trolleys below the worktop, ovens and boxes above. Faces +z before turning. */
function addGalleyBay(
    batch: StaticBatch,
    materials: CabinMaterials,
    place: (along: number, y: number, out: number) => Triple,
    turn: number
): void {
    const add = (
        size: Triple,
        material: CabinMaterials["steel"],
        along: number,
        y: number,
        out: number
    ) => batch.add(box(...size, 0.008), material, place(along, FLOOR + y, out), [0, turn, 0]);
    add([0.29, 0.92, 0.02], materials.steel, 0, 0.5, 0.012);
    add([0.2, 0.04, 0.03], materials.dark, 0, 0.86, 0.03);
    add([0.05, 0.05, 0.03], materials.headrest, 0.08, 0.76, 0.02);
    add([0.31, 0.03, 0.08], materials.trim, 0, 1.0, 0.03);
    add([0.29, 0.34, 0.02], materials.dark, 0, 1.28, 0.012);
    add([0.18, 0.025, 0.03], materials.steel, 0, 1.4, 0.03);
    add([0.29, 0.3, 0.02], materials.steel, 0, 1.64, 0.012);
    add([0.1, 0.03, 0.03], materials.dark, 0, 1.55, 0.03);
}

function addGalleys(batch: StaticBatch, materials: CabinMaterials): void {
    // Forward: along the right-hand side of the corridor.
    const { front, aft, inner } = FORWARD_BLOCK;
    const outer = 1.6;
    const top = ceilingAt(front);
    batch.add(box(outer - inner, top - FLOOR, aft - front), materials.unit, [
        (outer + inner) / 2,
        (top + FLOOR) / 2,
        (front + aft) / 2,
    ]);
    for (let i = 0; i < 3; i++) {
        const centre = front + 0.27 + i * 0.34;
        addGalleyBay(
            batch,
            materials,
            (along, y, out) => [inner - out, y, centre + along],
            -Math.PI / 2
        );
    }
    // Aft: across the rear wall.
    const depth = 0.32;
    const height = ceilingAt(AFT) - FLOOR;
    batch.add(box(1.96, height, depth), materials.unit, [0, FLOOR + height / 2, AFT - depth / 2]);
    for (let i = 0; i < 5; i++) {
        const centre = (i - 2) * 0.35;
        addGalleyBay(
            batch,
            materials,
            (along, y, out) => [centre - along, y, AFT - depth - out],
            Math.PI
        );
    }
    // Everything beside the galley up to the skin.
    const wall = AFT - 0.02;
    for (const side of [-1, 1]) {
        const points = [FLOOR, 0.6, 1.2, 1.7, ceilingAt(AFT)];
        for (let i = 0; i + 1 < points.length; i++) {
            const at = (y: number): Triple => [side * (wallAt(wall, y) + 0.03), y, wall];
            batch.add(
                panelQuad(
                    at(points[i]),
                    [0, points[i], wall],
                    [0, points[i + 1], wall],
                    at(points[i + 1])
                ),
                materials.wall
            );
        }
    }
}

/** Panel from the aisle to the wall, following the curve of the skin. */
function addPartitions(batch: StaticBatch, materials: CabinMaterials): void {
    const [forward] = PARTITIONS;
    // Step between the low entrance ceiling and the cabin, above the aisle opening.
    batch.add(box(2.2, 0.2, 0.05), materials.unit, [0, ceilingAt(forward - 1) + 0.08, forward]);
    for (const side of [-1, 1]) {
        const inner = side * 0.36;
        const levels = [FLOOR, 0.5, 1.0, 1.4, 1.75, ceilingAt(forward)];
        for (const z of [forward - 0.02, forward + 0.02]) {
            for (let i = 0; i + 1 < levels.length; i++) {
                const [low, high] = [levels[i], levels[i + 1]];
                batch.add(
                    panelQuad(
                        [inner, low, z],
                        [side * wallAt(z, low), low, z],
                        [side * wallAt(z, high), high, z],
                        [inner, high, z]
                    ),
                    materials.unit
                );
            }
        }
        const top = ceilingAt(forward);
        batch.add(box(0.03, top - FLOOR, 0.06, 0.012), materials.trim, [
            inner,
            (top + FLOOR) / 2,
            forward,
        ]);
        for (const [y, height, material] of [
            [0.62, 0.05, materials.headrest],
            [0.7, 0.02, materials.trim],
        ] as const) {
            batch.add(box(1.2, height, 0.006), material, [side * 1.02, y, forward - 0.024]);
        }
    }
}

export function addMonuments(batch: StaticBatch, materials: CabinMaterials): void {
    addDoors(batch, materials);
    addLavatory(batch, materials, -1, FORWARD_BLOCK);
    addLavatory(batch, materials, -1, AFT_BLOCK);
    addLavatory(batch, materials, 1, AFT_BLOCK);
    addGalleys(batch, materials);
    addPartitions(batch, materials);
}
