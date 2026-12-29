/** Side walls with window openings, floor, ceiling, light strips and overhead bins. */
import { ExtrudeGeometry, Path, PlaneGeometry, Shape, Vector2, type BufferGeometry } from "three";
import { box, type StaticBatch, type Triple } from "../../cockpit/geometry";
import { panelQuad } from "../../flightdeck/shell";
import {
    AFT,
    AFT_BLOCK,
    ceilingAt,
    DOORS,
    FLOOR,
    FORWARD_BLOCK,
    FRONT,
    PARTITIONS,
    ROWS,
    rowStation,
    wallAt,
    WINDOW_PITCH,
    WINDOWS,
} from "./layout";
import type { CabinMaterials } from "./materials";

const WINDOW = { centre: 0.97, width: 0.25, height: 0.35 };
const BAND = [WINDOW.centre - WINDOW.height / 2, WINDOW.centre + WINDOW.height / 2];
const LEVELS = [FLOOR, 0.4, BAND[0], BAND[1], 1.42, 1.75];

/** Quad on the wall lining, moved towards the centre line by `inset`. */
export function wallPatch(
    side: number,
    [front, aft]: [number, number],
    [low, high]: [number, number],
    inset = 0
): BufferGeometry {
    const at = (z: number, y: number): Triple => [side * (wallAt(z, y) - inset), y, z];
    return panelQuad(at(front, low), at(aft, low), at(aft, high), at(front, high));
}

function roundedRectangle<T extends Path>(path: T, width: number, height: number, radius: number) {
    const x = width / 2;
    const y = height / 2;
    path.moveTo(-x + radius, -y);
    path.lineTo(x - radius, -y);
    path.quadraticCurveTo(x, -y, x, -y + radius);
    path.lineTo(x, y - radius);
    path.quadraticCurveTo(x, y, x - radius, y);
    path.lineTo(-x + radius, y);
    path.quadraticCurveTo(-x, y, -x, y - radius);
    path.lineTo(-x, -y + radius);
    path.quadraticCurveTo(-x, -y, -x + radius, -y);
    return path;
}

/** Moulded frame that hides the square cut-out behind a rounded opening. */
export function windowFrame(width: number, height: number): BufferGeometry {
    const shape = roundedRectangle(new Shape(), width + 0.1, height + 0.1, 0.13);
    shape.holes.push(roundedRectangle(new Path(), width - 0.03, height - 0.03, 0.1));
    const options = { depth: 0.035, bevelEnabled: false, curveSegments: 5 };
    return new ExtrudeGeometry(shape, options).translate(0, 0, -0.02).rotateY(Math.PI / 2);
}

function addWalls(batch: StaticBatch, materials: CabinMaterials): void {
    // Station boundaries: one cell per window, plain panels ahead of and behind them.
    const half = WINDOW_PITCH / 2;
    const cells: { front: number; aft: number; window: boolean }[] = [];
    const plain = (from: number, to: number) => {
        const count = Math.ceil((to - from) / 0.4);
        for (let i = 0; i < count; i++) {
            const step = (to - from) / count;
            cells.push({ front: from + i * step, aft: from + (i + 1) * step, window: false });
        }
    };
    plain(FRONT, PARTITIONS[0]);
    plain(PARTITIONS[0], WINDOWS[0] - half);
    for (const z of WINDOWS) cells.push({ front: z - half, aft: z + half, window: true });
    plain(WINDOWS[WINDOWS.length - 1] + half, AFT);

    const frame = windowFrame(WINDOW.width, WINDOW.height);
    for (const side of [-1, 1]) {
        for (const { front, aft, window } of cells) {
            const levels = [...LEVELS, ceilingAt((front + aft) / 2) + 0.02];
            for (let i = 0; i + 1 < levels.length; i++) {
                const range: [number, number] = [levels[i], levels[i + 1]];
                if (!window || levels[i] !== BAND[0]) {
                    batch.add(wallPatch(side, [front, aft], range), materials.wall);
                    continue;
                }
                const centre = (front + aft) / 2;
                const edge = WINDOW.width / 2;
                batch.add(wallPatch(side, [front, centre - edge], range), materials.wall);
                batch.add(wallPatch(side, [centre + edge, aft], range), materials.wall);
                const lean = wallAt(centre, BAND[0]) - wallAt(centre, BAND[1]);
                batch.add(
                    frame,
                    materials.frame,
                    [side * wallAt(centre, WINDOW.centre), WINDOW.centre, centre],
                    [0, 0, side * Math.atan2(lean, WINDOW.height)]
                );
            }
        }
    }
}

function addFloorAndCeiling(batch: StaticBatch, materials: CabinMaterials): void {
    const stations = [FRONT, -13, -12.4, -11.8, -11.2, PARTITIONS[0]];
    while (stations[stations.length - 1] < AFT - 0.9) {
        stations.push(stations[stations.length - 1] + 0.8);
    }
    stations.push(AFT);
    for (let i = 0; i + 1 < stations.length; i++) {
        const [front, aft] = [stations[i], stations[i + 1]];
        const flat = (y: number, a: number, b: number) =>
            panelQuad([-a, y, front], [a, y, front], [b, y, aft], [-b, y, aft]);
        const high = ceilingAt((front + aft) / 2);
        batch.add(
            flat(high, wallAt(front, high) + 0.03, wallAt(aft, high) + 0.03),
            materials.ceiling
        );
        batch.add(flat(FLOOR, wallAt(front, FLOOR), wallAt(aft, FLOOR)), materials.carpet);
    }
    for (const [front, aft] of [
        [FRONT, PARTITIONS[0]],
        [AFT_BLOCK.front, AFT],
    ]) {
        const half = wallAt(front, FLOOR);
        const end = wallAt(aft, FLOOR);
        const y = FLOOR + 0.004;
        batch.add(
            panelQuad([-half, y, front], [half, y, front], [end, y, aft], [-end, y, aft]),
            materials.vinyl
        );
    }
    // Lamps over the entrances.
    for (const z of [FORWARD_BLOCK.front + 0.6, ...DOORS.map((door) => door - 0.05)]) {
        batch.add(box(0.5, 0.02, 0.16), materials.lamp, [0, ceilingAt(z) - 0.012, z]);
    }
}

function addBins(batch: StaticBatch, materials: CabinMaterials): void {
    const points: [number, number][] = [
        [1.78, 1.42],
        [0.92, 1.47],
        [0.8, 1.53],
        [0.76, 1.64],
        [0.84, 1.86],
        [1.0, 1.95],
        [1.5, 1.95],
    ];
    const profile = (side: number) => new Shape(points.map(([x, y]) => new Vector2(side * x, y)));
    const [front, aft] = [PARTITIONS[0] + 0.02, PARTITIONS[1] - 0.02];
    const count = 20;
    const length = (aft - front) / count;
    const options = { depth: length - 0.012, bevelEnabled: false };
    const shapes = [1, -1].map((side) => new ExtrudeGeometry(profile(side), options));
    for (let i = 0; i < count; i++) {
        const z = front + i * length;
        for (const shape of shapes) batch.add(shape, materials.bin, [0, 0, z]);
        for (const side of [-1, 1]) {
            const handle: Triple = [side * 0.765, 1.62, z + length / 2];
            batch.add(box(0.012, 0.03, 0.16, 0.005), materials.trim, handle);
        }
    }
    const middle = (front + aft) / 2;
    for (const side of [-1, 1]) {
        batch.add(box(0.05, 0.03, aft - front), materials.lamp, [side * 0.93, 1.98, middle]);
        for (let row = 0; row < ROWS; row++) {
            const z = rowStation(row) - 0.2;
            batch.add(box(0.5, 0.012, 0.16, 0.005), materials.trim, [side * 1.2, 1.447, z]);
            // The belt sign faces the passengers of the row behind it.
            batch.add(box(0.22, 0.06, 0.03, 0.006), materials.trim, [side * 1.05, 1.42, z + 0.09]);
            const sign = new PlaneGeometry(0.2, 0.05);
            batch.add(sign, materials.belts, [side * 1.05, 1.42, z + 0.1055]);
        }
    }
}

export function addLining(batch: StaticBatch, materials: CabinMaterials): void {
    addWalls(batch, materials);
    addFloorAndCeiling(batch, materials);
    addBins(batch, materials);
}
