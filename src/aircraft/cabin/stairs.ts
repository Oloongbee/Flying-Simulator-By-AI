/** Stairs between two floors with their walls, handrails and the balustrade above. */
import { type StaticBatch, type Triple } from "../cockpit/geometry";
import { beam, panelQuad } from "../flightdeck/shell";
import type { CabinMaterials } from "./materials";
import { box } from "./parts";
import { STAIR_HALF, type CabinPlan, type Stairs } from "./plan";

const RISER = 0.2;
const RAIL = 0.9;

function addSteps(
    batch: StaticBatch,
    materials: CabinMaterials,
    { low, high }: Stairs,
    width: number
): void {
    const rise = high.floor - low.floor;
    const run = high.z - low.z;
    const count = Math.round(rise / RISER);
    const depth = Math.abs(run) / count;
    for (let i = 0; i < count; i++) {
        const top = low.floor + ((i + 1) * rise) / count;
        const z = low.z + ((i + 0.5) * run) / count;
        const height = top - low.floor;
        batch.add(box(width, height, depth), materials.carpet, [0, low.floor + height / 2, z]);
        // Bright edge of each step.
        const edge = z - (Math.sign(run) * depth) / 2;
        batch.add(box(width, 0.03, 0.03, 0.006), materials.headrest, [0, top - 0.012, edge]);
    }
}

function addWell(
    batch: StaticBatch,
    materials: CabinMaterials,
    { low, high }: Stairs,
    ceiling: number
): void {
    const half = STAIR_HALF + 0.02;
    const away = Math.sign(low.z - high.z);
    const mouth = low.z + away * 0.2;
    const length = Math.abs(mouth - high.z);
    const middle = (mouth + high.z) / 2;
    const height = high.floor - low.floor;
    const solid = Math.abs(low.z - high.z);
    for (const side of [-1, 1]) {
        const x = side * half;
        const wall: Triple = [x, low.floor + height / 2, (low.z + high.z) / 2];
        batch.add(box(0.04, height, solid), materials.unit, wall);
        // Between the ceiling below and the floor above, over the lowest step.
        const gap = high.floor - ceiling;
        const lintel: Triple = [x, ceiling + gap / 2, (low.z + mouth) / 2];
        batch.add(box(0.04, gap, 0.2), materials.unit, lintel);
        // Balustrade on the upper floor.
        const panel: Triple = [x, high.floor + RAIL / 2, middle];
        batch.add(box(0.03, RAIL, length), materials.unit, panel);
        const rail: Triple = [x, high.floor + RAIL, middle];
        batch.add(box(0.06, 0.05, length + 0.05, 0.02), materials.trim, rail);
        const inside = side * (STAIR_HALF - 0.05);
        const from: Triple = [inside, low.floor + 0.88, low.z];
        const to: Triple = [inside, high.floor + 0.88, high.z];
        batch.add(beam(from, to, 0.035), materials.steel);
    }
    const back = panelQuad(
        [-half, low.floor, high.z],
        [half, low.floor, high.z],
        [half, high.floor, high.z],
        [-half, high.floor, high.z]
    );
    batch.add(back, materials.unit);
    const over = high.floor + RAIL - ceiling;
    batch.add(box(half * 2, over, 0.03), materials.unit, [0, ceiling + over / 2, mouth]);
    const rail: Triple = [0, high.floor + RAIL, mouth];
    batch.add(box(half * 2, 0.05, 0.06, 0.02), materials.trim, rail);
}

/** Steps down from the flight deck, with the landing outside its door. */
function addLanding(
    batch: StaticBatch,
    materials: CabinMaterials,
    { low, high }: Stairs,
    door: number
): void {
    const height = high.floor - low.floor;
    const length = Math.abs(high.z - door);
    const place: Triple = [0, low.floor + height / 2, (high.z + door) / 2];
    batch.add(box(0.9, height, length), materials.carpet, place);
    for (const side of [-1, 1]) {
        const from: Triple = [side * 0.41, high.floor + 0.9, high.z - 0.1];
        const to: Triple = [side * 0.41, low.floor + 0.9, low.z];
        batch.add(beam(from, to, 0.03), materials.steel);
    }
}

export function addStairs(batch: StaticBatch, materials: CabinMaterials, plan: CabinPlan): void {
    for (const stairs of plan.stairs) {
        addSteps(batch, materials, stairs, stairs.enclosed ? STAIR_HALF * 2 : 0.9);
        if (!stairs.enclosed) {
            addLanding(batch, materials, stairs, plan.cockpit.aft);
            continue;
        }
        const below = plan.decks.find(({ floor }) => floor === stairs.low.floor)!;
        const middle = (stairs.low.z + stairs.high.z) / 2;
        const { height } = below.ceilings.find(({ until }) => middle < until)!;
        addWell(batch, materials, stairs, height);
    }
}
