/** Side walls with window openings, floor, ceiling and end walls of one deck. */
import { ExtrudeGeometry, Path, Shape, type BufferGeometry } from "three";
import { type StaticBatch, type Triple } from "../cockpit/geometry";
import { panelQuad } from "../flightdeck/shell";
import type { CabinMaterials } from "./materials";
import { box } from "./parts";
import { STAIR_HALF, type DeckShape } from "./plan";

const WINDOW = { width: 0.25, height: 0.35 };
/** Longest flat piece along the cabin. */
const STEP = 0.8;

export type Range = [low: number, high: number];

/** Quad on the wall lining, moved towards the centre line by `inset`. */
export function wallPatch(
    shape: DeckShape,
    side: number,
    [front, aft]: Range,
    [low, high]: Range,
    inset = 0
): BufferGeometry {
    const at = (z: number, y: number): Triple => [side * (shape.wall(z, y) - inset), y, z];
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

/** Splits a length into pieces of at most `longest`. */
export function pieces([from, to]: Range, longest: number): Range[] {
    const count = Math.max(1, Math.ceil((to - from) / longest - 1e-6));
    const step = (to - from) / count;
    return Array.from({ length: count }, (_, i) => [from + i * step, from + (i + 1) * step]);
}

/** Pieces between the given edges, so that nothing changes within one of them. */
function cellsBetween(edges: number[], front: number, aft: number, longest: number): Range[] {
    const inner = edges.filter((z) => z > front + 0.01 && z < aft - 0.01);
    const sorted = [front, ...inner.sort((a, b) => a - b), aft];
    return sorted.slice(1).flatMap((end, i) => pieces([sorted[i], end], longest));
}

function addWalls(batch: StaticBatch, materials: CabinMaterials, shape: DeckShape): void {
    const { plan } = shape;
    const { front, aft, floor, windows } = plan;
    const half = windows.pitch / 2;
    const stations = shape.windowStations;
    const edges = [
        ...stations.flatMap((z) => [z - half, z + half]),
        ...plan.ceilings.map(({ until }) => until),
    ];
    const middle = floor + plan.windowHeight;
    const band: Range = [middle - WINDOW.height / 2, middle + WINDOW.height / 2];
    const frame = windowFrame(WINDOW.width, WINDOW.height);
    for (const cell of cellsBetween(edges, front, aft, windows.pitch + 0.01)) {
        const centre = (cell[0] + cell[1]) / 2;
        const glazed = stations.some((z) => Math.abs(z - centre) < 0.02);
        // Reaches above the ceiling, or sunlight bleeds through where the two meet.
        const top = shape.ceiling(centre) + 0.1;
        const levels = [floor, floor + 0.37, ...band, floor + 1.42, floor + 1.75];
        levels.push(...pieces([floor + 1.75, top], 0.3).map(([, high]) => high));
        for (const side of [-1, 1]) {
            for (let i = 0; i + 1 < levels.length; i++) {
                const range: Range = [levels[i], levels[i + 1]];
                if (!glazed || levels[i] !== band[0]) {
                    batch.add(wallPatch(shape, side, cell, range), materials.wall);
                    continue;
                }
                const edge = WINDOW.width / 2;
                const before: Range = [cell[0], centre - edge];
                const after: Range = [centre + edge, cell[1]];
                batch.add(wallPatch(shape, side, before, range), materials.wall);
                batch.add(wallPatch(shape, side, after, range), materials.wall);
                const lean = shape.wall(centre, band[0]) - shape.wall(centre, band[1]);
                batch.add(
                    frame,
                    materials.frame,
                    [side * shape.wall(centre, middle), middle, centre],
                    [0, 0, side * Math.atan2(lean, WINDOW.height)]
                );
            }
        }
    }
}

function addFloorAndCeiling(batch: StaticBatch, materials: CabinMaterials, shape: DeckShape): void {
    const { plan } = shape;
    const { front, aft, floor } = plan;
    const wells = { floor: shape.openings("floor"), ceiling: shape.openings("ceiling") };
    const edges = [
        ...plan.vinyl.flat(),
        ...plan.ceilings.map(({ until }) => until),
        ...wells.floor.flat(),
        ...wells.ceiling.flat(),
    ];
    const within = (ranges: Range[], z: number) => ranges.some(([a, b]) => z > a && z < b);
    for (const [near, far] of cellsBetween(edges, front, aft, STEP)) {
        const middle = (near + far) / 2;
        const flat = (y: number, open: boolean, extra: number) => {
            const [a, b] = [shape.wall(near, y) + extra, shape.wall(far, y) + extra];
            const strip = (left: Range, right: Range) =>
                panelQuad(
                    [left[0], y, near],
                    [right[0], y, near],
                    [right[1], y, far],
                    [left[1], y, far]
                );
            // The edge ends inside the walls of the stairs.
            const hole: Range = [STAIR_HALF + 0.02, STAIR_HALF + 0.02];
            if (!open) return [strip([-a, -b], [a, b])];
            return [strip([-a, -b], [-hole[0], -hole[1]]), strip(hole, [a, b])];
        };
        const cover = within(plan.vinyl, middle) ? materials.vinyl : materials.carpet;
        for (const piece of flat(floor, within(wells.floor, middle), 0)) batch.add(piece, cover);
        const high = shape.ceiling(middle);
        for (const piece of flat(high, within(wells.ceiling, middle), 0.03)) {
            batch.add(piece, materials.ceiling);
        }
    }
    // Panels where the ceiling height changes.
    for (let i = 0; i + 1 < plan.ceilings.length; i++) {
        const { until, height } = plan.ceilings[i];
        const other = plan.ceilings[i + 1].height;
        const rise = Math.abs(other - height);
        const width = shape.wall(until, Math.max(other, height)) * 2 + 0.06;
        const place: Triple = [0, (height + other) / 2, until];
        batch.add(box(width, rise + 0.04, 0.05), materials.unit, place);
    }
    // Lamps over the doors and in the corridor behind the flight deck.
    const lamps = plan.doors.map((door) => door - 0.05);
    if (!plan.walls.front) lamps.push(front + 0.68);
    for (const z of lamps) {
        const width = z < front + 1 ? 0.5 : plan.bins.inner * 0.66;
        batch.add(box(width, 0.02, 0.16), materials.lamp, [0, shape.ceiling(z) - 0.012, z]);
    }
}

function addEndWalls(batch: StaticBatch, materials: CabinMaterials, shape: DeckShape): void {
    const { plan } = shape;
    const ends = [
        { wanted: plan.walls.front, z: plan.front + 0.02 },
        { wanted: plan.walls.aft, z: plan.aft - 0.02 },
    ];
    for (const { wanted, z } of ends) {
        if (!wanted) continue;
        for (const [low, high] of pieces([plan.floor, shape.ceiling(z)], 0.15)) {
            const [a, b] = [shape.wall(z, low) + 0.05, shape.wall(z, high) + 0.05];
            const quad = panelQuad([-a, low, z], [a, low, z], [b, high, z], [-b, high, z]);
            batch.add(quad, materials.wall);
        }
    }
}

export function addLining(batch: StaticBatch, materials: CabinMaterials, shape: DeckShape): void {
    addWalls(batch, materials, shape);
    addFloorAndCeiling(batch, materials, shape);
    addEndWalls(batch, materials, shape);
}
