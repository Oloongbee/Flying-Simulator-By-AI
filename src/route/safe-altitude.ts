/** Lowest safe altitudes on a coarse grid, and the shortest way between the mountains. */
import type { TerrainSampler } from "../core/types";
import { distanceTo, type GroundPoint } from "./geometry";

type Terrain = Pick<TerrainSampler, "heightAt">;

const CELL = 500;
const SIZE = 132;
const ORIGIN = (-SIZE * CELL) / 2;
const SAMPLES = 4;
/** Cells around a point that count as below it. */
const REACH = 2;
/** Metres kept above everything en route. */
export const CLEARANCE = 300;

const DIRECTIONS = [-1, 0, 1].flatMap((column) =>
    [-1, 0, 1].filter((row) => column || row).map((row) => [column, row])
);

const clampCell = (cell: number) => Math.min(SIZE - 1, Math.max(0, cell));
const cellOf = (value: number) => clampCell(Math.floor((value - ORIGIN) / CELL));
const centreOf = (index: number): GroundPoint => ({
    east: ORIGIN + ((index % SIZE) + 0.5) * CELL,
    south: ORIGIN + (Math.floor(index / SIZE) + 0.5) * CELL,
});

/** True when the aircraft can be at `altitude` metres after `flown` metres near `place`. */
export type Reachable = (altitude: number, flown: number, place: GroundPoint) => boolean;

export class SafeAltitudes {
    private readonly floor = new Float32Array(SIZE * SIZE);

    constructor(terrain: Terrain) {
        const highest = new Float32Array(SIZE * SIZE);
        for (let index = 0; index < highest.length; index++) {
            const { east, south } = centreOf(index);
            let height = 0;
            for (let sample = 0; sample < SAMPLES * SAMPLES; sample++) {
                const x = ((sample % SAMPLES) + 0.5) / SAMPLES - 0.5;
                const z = (Math.floor(sample / SAMPLES) + 0.5) / SAMPLES - 0.5;
                height = Math.max(height, terrain.heightAt(east + x * CELL, south + z * CELL));
            }
            highest[index] = height;
        }
        for (let row = 0; row < SIZE; row++) {
            for (let column = 0; column < SIZE; column++) {
                let height = 0;
                for (let down = -REACH; down <= REACH; down++) {
                    for (let across = -REACH; across <= REACH; across++) {
                        const near = clampCell(row + down) * SIZE + clampCell(column + across);
                        height = Math.max(height, highest[near]);
                    }
                }
                this.floor[row * SIZE + column] = height + CLEARANCE;
            }
        }
    }

    /** Metres above sea level. */
    at({ east, south }: GroundPoint): number {
        return this.floor[cellOf(south) * SIZE + cellOf(east)];
    }

    /** Highest safe altitude inside a circle. */
    around(centre: GroundPoint, radius: number): number {
        let highest = this.at(centre);
        for (let east = -radius; east <= radius; east += CELL) {
            for (let south = -radius; south <= radius; south += CELL) {
                if (Math.hypot(east, south) > radius) continue;
                const place = { east: centre.east + east, south: centre.south + south };
                highest = Math.max(highest, this.at(place));
            }
        }
        return highest;
    }

    private clear(from: GroundPoint, to: GroundPoint, flown: number, reachable: Reachable) {
        const length = distanceTo(from, to);
        const steps = Math.ceil(length / (CELL / 2));
        for (let step = 0; step <= steps; step++) {
            const share = steps ? step / steps : 0;
            const place = {
                east: from.east + (to.east - from.east) * share,
                south: from.south + (to.south - from.south) * share,
            };
            if (!reachable(this.at(place), flown + length * share, place)) return false;
        }
        return true;
    }

    /**
     * Corners between `from` and `to` that avoid terrain the aircraft cannot top yet or any more;
     * empty for a straight line, null when there is no way.
     */
    findWay(from: GroundPoint, to: GroundPoint, reachable: Reachable): GroundPoint[] | null {
        if (this.clear(from, to, 0, reachable)) return [];
        const cells = this.search(from, to, reachable);
        if (!cells) return null;
        // Keep only the corners that a straight line cannot skip.
        const corners: GroundPoint[] = [];
        let anchor = from;
        let flown = 0;
        let index = 0;
        while (index < cells.length) {
            let next = index;
            for (let probe = cells.length; probe > index; probe--) {
                const place = probe === cells.length ? to : cells[probe];
                if (this.clear(anchor, place, flown, reachable)) {
                    next = probe;
                    break;
                }
            }
            if (next === cells.length) return corners;
            corners.push(cells[next]);
            flown += distanceTo(anchor, cells[next]);
            anchor = cells[next];
            index = next === index ? index + 1 : next;
        }
        return corners;
    }

    /** A* over the grid. */
    private search(from: GroundPoint, to: GroundPoint, reachable: Reachable): GroundPoint[] | null {
        const start = cellOf(from.south) * SIZE + cellOf(from.east);
        const goal = cellOf(to.south) * SIZE + cellOf(to.east);
        const flown = new Float32Array(SIZE * SIZE).fill(Infinity);
        const parent = new Int32Array(SIZE * SIZE).fill(-1);
        const done = new Uint8Array(SIZE * SIZE);
        const target = centreOf(goal);
        const open = new Heap();
        flown[start] = 0;
        open.push(start, distanceTo(centreOf(start), target));
        for (let cell = open.pop(); cell >= 0; cell = open.pop()) {
            if (cell === goal) break;
            if (done[cell]) continue;
            done[cell] = 1;
            const column = cell % SIZE;
            const row = Math.floor(cell / SIZE);
            for (const [across, down] of DIRECTIONS) {
                const [x, z] = [column + across, row + down];
                if (x < 0 || z < 0 || x >= SIZE || z >= SIZE) continue;
                const next = z * SIZE + x;
                const total = flown[cell] + CELL * Math.hypot(across, down);
                if (total >= flown[next]) continue;
                const place = centreOf(next);
                if (next !== goal && !reachable(this.floor[next], total, place)) continue;
                flown[next] = total;
                parent[next] = cell;
                open.push(next, total + distanceTo(place, target));
            }
        }
        if (parent[goal] < 0) return null;
        const cells: GroundPoint[] = [];
        for (let cell = parent[goal]; cell !== start && cell >= 0; cell = parent[cell]) {
            cells.unshift(centreOf(cell));
        }
        return cells;
    }
}

/** Binary heap of cell numbers, smallest cost first. */
class Heap {
    private readonly cells: number[] = [];
    private readonly costs: number[] = [];

    push(cell: number, cost: number): void {
        const { cells, costs } = this;
        let index = cells.length;
        while (index > 0) {
            const above = (index - 1) >> 1;
            if (costs[above] <= cost) break;
            cells[index] = cells[above];
            costs[index] = costs[above];
            index = above;
        }
        cells[index] = cell;
        costs[index] = cost;
    }

    /** The cheapest cell, or -1 when the heap is empty. */
    pop(): number {
        const { cells, costs } = this;
        if (cells.length === 0) return -1;
        const first = cells[0];
        const cell = cells.pop()!;
        const cost = costs.pop()!;
        const size = cells.length;
        let index = 0;
        while (size > 0) {
            let child = index * 2 + 1;
            if (child >= size) break;
            if (child + 1 < size && costs[child + 1] < costs[child]) child++;
            if (costs[child] >= cost) break;
            cells[index] = cells[child];
            costs[index] = costs[child];
            index = child;
        }
        if (size > 0) {
            cells[index] = cell;
            costs[index] = cost;
        }
        return first;
    }
}

const cache = new WeakMap<Terrain, SafeAltitudes>();

/** The grid of a world, made once on first use. */
export function safeAltitudes(terrain: Terrain): SafeAltitudes {
    let altitudes = cache.get(terrain);
    if (!altitudes) cache.set(terrain, (altitudes = new SafeAltitudes(terrain)));
    return altitudes;
}
