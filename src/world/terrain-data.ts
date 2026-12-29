/** Heightmap, land cover and ground queries. Pure TypeScript so physics tests can run it in Node. */
import { yieldToPage } from "../core/yield";
import type { Airport, SurfaceKind } from "../core/types";
import {
    CITY_CENTER,
    HEIGHTMAP_SIZE,
    HOME_AIRPORT,
    HOME_FLAT_RADIUS,
    NORTH_AIRPORT,
    NORTH_FLAT_RADIUS,
    SEA_LEVEL,
    VALLEY_AIRPORT,
    VALLEY_FLAT_RADIUS,
    WORLD_EXTENT,
} from "./layout";
import { harborHeight, harborSurface } from "./harbor/plan";
import { fbm, smoothstep } from "./noise";
import { terrainHeight, valleyPosition, VALLEY_HALF_WIDTH } from "./terrain-height";
import { createRoads, VILLAGES, type GroundPoint } from "./terrain-roads";

export const CELL_SIZE = WORLD_EXTENT / HEIGHTMAP_SIZE;
/** World coordinate (east or south) of the first texel. */
export const GRID_ORIGIN = -WORLD_EXTENT / 2 + CELL_SIZE / 2;

export interface TerrainData {
    /** Row-major, row = south index, HEIGHTMAP_SIZE squared, metres. Sea floor is negative. */
    heights: Float32Array;
    /** Same layout, 0 … 255. */
    forest: Uint8Array;
    urban: Uint8Array;
    heightAt(east: number, south: number): number;
    surfaceAt(east: number, south: number): SurfaceKind;
    forestDensityAt(east: number, south: number): number;
    urbanDensityAt(east: number, south: number): number;
    roads: ReadonlyArray<ReadonlyArray<GroundPoint>>;
}

/** Bilinear lookup; the terrain vertex shader repeats exactly this on the same data. */
function bilinear(grid: Float32Array | Uint8Array, east: number, south: number): number {
    const last = HEIGHTMAP_SIZE - 1;
    const gridX = Math.min(last, Math.max(0, (east - GRID_ORIGIN) / CELL_SIZE));
    const gridZ = Math.min(last, Math.max(0, (south - GRID_ORIGIN) / CELL_SIZE));
    const column = Math.min(last - 1, Math.floor(gridX));
    const row = Math.min(last - 1, Math.floor(gridZ));
    const tx = gridX - column;
    const tz = gridZ - row;
    const index = row * HEIGHTMAP_SIZE + column;
    const near = grid[index] + (grid[index + 1] - grid[index]) * tx;
    const far =
        grid[index + HEIGHTMAP_SIZE] +
        (grid[index + HEIGHTMAP_SIZE + 1] - grid[index + HEIGHTMAP_SIZE]) * tx;
    return near + (far - near) * tz;
}

const distanceTo = ({ center }: Airport, east: number, south: number): number =>
    Math.hypot(east - center.x, south - center.z);

function urbanValue(east: number, south: number, height: number): number {
    if (height < 2) return 0;
    const cityRange = Math.hypot(east - CITY_CENTER.east, south - CITY_CENTER.south);
    let density = smoothstep(1800, 300, cityRange + fbm(east / 420, south / 420, 3) * 550);
    for (const village of VILLAGES) {
        const range = Math.hypot(east - village.east, south - village.south);
        if (range > village.radius * 2) continue;
        const ragged = range + fbm(east / 180, south / 180, 2) * village.radius * 0.7;
        density = Math.max(density, smoothstep(village.radius, village.radius * 0.3, ragged) * 0.6);
    }
    return density;
}

function forestValue(east: number, south: number, height: number, slope: number): number {
    if (height < 3.5) return 0;
    if (Math.hypot(east, south) < HOME_FLAT_RADIUS * 0.75) return 0;
    if (Math.abs(south) < 450 && Math.abs(east) < 5000) return 0;
    if (distanceTo(VALLEY_AIRPORT, east, south) < VALLEY_FLAT_RADIUS * 0.8) return 0;
    if (distanceTo(NORTH_AIRPORT, east, south) < NORTH_FLAT_RADIUS) return 0;
    const valley = valleyPosition(east, south);
    if (valley.distance < VALLEY_HALF_WIDTH * 0.7 && valley.along < 7000) return 0;
    const patches =
        fbm(east / 1100 + 50, south / 1100 + 80, 4) + fbm(east / 260, south / 260, 2) * 0.25;
    // Hills and mountain flanks are mostly wooded, the farm plain only has copses.
    const upland = smoothstep(40, 260, height) * 0.3 + smoothstep(0.08, 0.3, slope) * 0.15;
    let density = smoothstep(0.24 - upland, 0.42 - upland, patches);
    density *= smoothstep(1080, 820, height + fbm(east / 300, south / 300, 2) * 160);
    return density * smoothstep(0.95, 0.6, slope);
}

/** Generates everything, yielding the fraction done so a page can stay responsive. */
function* generate(): Generator<number, TerrainData> {
    const size = HEIGHTMAP_SIZE;
    const heights = new Float32Array(size * size);
    const forest = new Uint8Array(size * size);
    const urban = new Uint8Array(size * size);
    for (let row = 0; row < size; row++) {
        const south = GRID_ORIGIN + row * CELL_SIZE;
        for (let column = 0; column < size; column++) {
            heights[row * size + column] = terrainHeight(GRID_ORIGIN + column * CELL_SIZE, south);
        }
        if (row % 64 === 63) yield (0.75 * (row + 1)) / size;
    }
    for (let row = 1; row < size - 1; row++) {
        const south = GRID_ORIGIN + row * CELL_SIZE;
        for (let column = 1; column < size - 1; column++) {
            const index = row * size + column;
            const height = heights[index];
            if (height <= 0) continue;
            const east = GRID_ORIGIN + column * CELL_SIZE;
            const slope = Math.hypot(
                (heights[index + 1] - heights[index - 1]) / (2 * CELL_SIZE),
                (heights[index + size] - heights[index - size]) / (2 * CELL_SIZE)
            );
            const town = urbanValue(east, south, height);
            urban[index] = Math.round(town * 255);
            forest[index] = Math.round(forestValue(east, south, height, slope) * (1 - town) * 255);
        }
        if (row % 128 === 127) yield 0.75 + (0.25 * row) / size;
    }

    // The islands are analytic and have their own mesh; the heightmap under them stays sea floor.
    const heightAt = (east: number, south: number): number =>
        harborHeight(east, south) ?? Math.max(SEA_LEVEL, bilinear(heights, east, south));

    const surfaceAt = (east: number, south: number): SurfaceKind => {
        const island = harborSurface(east, south);
        if (island) return island;
        const height = bilinear(heights, east, south);
        if (height <= SEA_LEVEL + 0.05) return "water";
        if (distanceTo(HOME_AIRPORT, east, south) < HOME_FLAT_RADIUS) return "grass";
        if (distanceTo(VALLEY_AIRPORT, east, south) < VALLEY_FLAT_RADIUS) return "grass";
        if (distanceTo(NORTH_AIRPORT, east, south) < NORTH_FLAT_RADIUS) return "grass";
        const slope = Math.hypot(
            bilinear(heights, east + 24, south) - bilinear(heights, east - 24, south),
            bilinear(heights, east, south + 24) - bilinear(heights, east, south - 24)
        );
        const wooded = bilinear(forest, east, south) > 100;
        return height < 3 || height > 650 || slope / 48 > 0.12 || wooded ? "rough" : "grass";
    };

    return {
        heights,
        forest,
        urban,
        heightAt,
        surfaceAt,
        forestDensityAt: (east, south) => bilinear(forest, east, south) / 255,
        urbanDensityAt: (east, south) => bilinear(urban, east, south) / 255,
        roads: createRoads(),
    };
}

export function createTerrainData(): TerrainData {
    const steps = generate();
    for (;;) {
        const step = steps.next();
        if (step.done) return step.value;
    }
}

export async function createTerrainDataAsync(
    onProgress: (fraction: number) => void
): Promise<TerrainData> {
    const steps = generate();
    for (;;) {
        const step = steps.next();
        if (step.done) return step.value;
        onProgress(step.value);
        await yieldToPage();
    }
}
