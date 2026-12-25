/** Fast "how close is the nearest road" queries. */
import type { SceneryContext } from "./index";

const CELL = 96;
const REACH = 32;

export function createRoadIndex(roads: SceneryContext["roads"]) {
    const cells = new Map<number, number[]>();
    const segments: number[] = [];
    const key = (column: number, row: number) => (column + 2048) * 4096 + row + 2048;
    for (const road of roads) {
        for (let index = 1; index < road.length; index++) {
            const from = road[index - 1];
            const to = road[index];
            const offset = segments.push(from.east, from.south, to.east, to.south) - 4;
            const lastColumn = Math.floor((Math.max(from.east, to.east) + REACH) / CELL);
            const lastRow = Math.floor((Math.max(from.south, to.south) + REACH) / CELL);
            const firstColumn = Math.floor((Math.min(from.east, to.east) - REACH) / CELL);
            const firstRow = Math.floor((Math.min(from.south, to.south) - REACH) / CELL);
            for (let column = firstColumn; column <= lastColumn; column++) {
                for (let row = firstRow; row <= lastRow; row++) {
                    const list = cells.get(key(column, row));
                    if (list) {
                        list.push(offset);
                    } else {
                        cells.set(key(column, row), [offset]);
                    }
                }
            }
        }
    }
    /** True when a road centreline lies within `distance` (at most 32 m). */
    return function isNearRoad(east: number, south: number, distance: number): boolean {
        const list = cells.get(key(Math.floor(east / CELL), Math.floor(south / CELL)));
        if (!list) {
            return false;
        }
        for (const offset of list) {
            const ax = segments[offset];
            const az = segments[offset + 1];
            const dx = segments[offset + 2] - ax;
            const dz = segments[offset + 3] - az;
            const length = dx * dx + dz * dz || 1;
            const t = Math.min(1, Math.max(0, ((east - ax) * dx + (south - az) * dz) / length));
            if (Math.hypot(east - ax - dx * t, south - az - dz * t) < distance) {
                return true;
            }
        }
        return false;
    };
}

export type IsNearRoad = ReturnType<typeof createRoadIndex>;
