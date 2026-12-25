/** GPU textures derived from the terrain data: heights, normals, land cover and detail noise. */
import {
    DataTexture,
    FloatType,
    LinearFilter,
    LinearMipmapLinearFilter,
    RedFormat,
    RepeatWrapping,
    RGBAFormat,
    UnsignedByteType,
} from "three";
import { SHORE_ROAD } from "./harbor/plan";
import { HEIGHTMAP_SIZE, WORLD_EXTENT } from "./layout";
import { noise } from "./noise";
import { CELL_SIZE, type TerrainData } from "./terrain-data";

const LAND_SIZE = 2048;
/** Signed road distance is stored within +/- this many metres. */
export const ROAD_RANGE = 64;

function byteTexture(data: Uint8Array, size: number, mipmaps: boolean): DataTexture {
    const texture = new DataTexture(data, size, size, RGBAFormat, UnsignedByteType);
    texture.magFilter = LinearFilter;
    texture.minFilter = mipmaps ? LinearMipmapLinearFilter : LinearFilter;
    texture.generateMipmaps = mipmaps;
    texture.anisotropy = 8;
    texture.needsUpdate = true;
    return texture;
}

export function createHeightTexture(terrain: TerrainData): DataTexture {
    const size = HEIGHTMAP_SIZE;
    const texture = new DataTexture(terrain.heights, size, size, RedFormat, FloatType);
    texture.needsUpdate = true;
    return texture;
}

/** RG: normal x and z. B: ambient shading from local concavity. */
export function createNormalTexture(terrain: TerrainData): DataTexture {
    const size = HEIGHTMAP_SIZE;
    const { heights } = terrain;
    const data = new Uint8Array(size * size * 4);
    const at = (column: number, row: number): number =>
        heights[
            Math.min(size - 1, Math.max(0, row)) * size + Math.min(size - 1, Math.max(0, column))
        ];
    for (let row = 0; row < size; row++) {
        for (let column = 0; column < size; column++) {
            const slopeX = (at(column + 1, row) - at(column - 1, row)) / (2 * CELL_SIZE);
            const slopeZ = (at(column, row + 1) - at(column, row - 1)) / (2 * CELL_SIZE);
            const length = Math.hypot(slopeX, 1, slopeZ);
            const around =
                (at(column + 4, row) +
                    at(column - 4, row) +
                    at(column, row + 4) +
                    at(column, row - 4)) /
                4;
            const hollow = Math.min(1, Math.max(0, (around - at(column, row)) / 70));
            const offset = (row * size + column) * 4;
            data[offset] = Math.round((-slopeX / length) * 127 + 128);
            data[offset + 1] = Math.round((-slopeZ / length) * 127 + 128);
            data[offset + 2] = Math.round(255 * (1 - hollow * 0.45));
            data[offset + 3] = 255;
        }
    }
    return byteTexture(data, size, true);
}

/** R: signed road distance. G: unsigned road distance (0 … 128 m). B: forest. A: urban. */
export function createLandTexture(terrain: TerrainData): DataTexture {
    const size = LAND_SIZE;
    const texel = WORLD_EXTENT / size;
    const half = WORLD_EXTENT / 2;
    const signed = new Float32Array(size * size).fill(ROAD_RANGE);
    const unsigned = new Float32Array(size * size).fill(128);
    for (const road of [...terrain.roads, SHORE_ROAD]) {
        for (let i = 0; i + 1 < road.length; i++) {
            const from = road[i];
            const to = road[i + 1];
            const alongX = to.east - from.east;
            const alongZ = to.south - from.south;
            const lengthSquared = alongX * alongX + alongZ * alongZ || 1;
            const toColumn = (east: number): number => Math.floor((east + half) / texel);
            const lastColumn = toColumn(Math.max(from.east, to.east) + 80);
            const lastRow = toColumn(Math.max(from.south, to.south) + 80);
            for (let row = toColumn(Math.min(from.south, to.south) - 80); row <= lastRow; row++) {
                for (
                    let column = toColumn(Math.min(from.east, to.east) - 80);
                    column <= lastColumn;
                    column++
                ) {
                    if (row < 0 || column < 0 || row >= size || column >= size) continue;
                    const x = (column + 0.5) * texel - half - from.east;
                    const z = (row + 0.5) * texel - half - from.south;
                    const t = Math.min(1, Math.max(0, (x * alongX + z * alongZ) / lengthSquared));
                    const distance = Math.hypot(x - alongX * t, z - alongZ * t);
                    const index = row * size + column;
                    if (distance >= unsigned[index]) continue;
                    unsigned[index] = distance;
                    const side = alongX * z - alongZ * x >= 0 ? 1 : -1;
                    signed[index] = side * Math.min(distance, ROAD_RANGE);
                }
            }
        }
    }
    const data = new Uint8Array(size * size * 4);
    for (let row = 0; row < size; row++) {
        const south = (row + 0.5) * texel - half;
        for (let column = 0; column < size; column++) {
            const east = (column + 0.5) * texel - half;
            const index = row * size + column;
            data[index * 4] = Math.round((signed[index] / ROAD_RANGE) * 127 + 128);
            data[index * 4 + 1] = Math.round((unsigned[index] / 128) * 255);
            data[index * 4 + 2] = Math.round(terrain.forestDensityAt(east, south) * 255);
            data[index * 4 + 3] = Math.round(terrain.urbanDensityAt(east, south) * 255);
        }
    }
    return byteTexture(data, size, false);
}

/** Four independent tileable fractal noises, one per channel, mean 0.5. */
export function createNoiseTexture(): DataTexture {
    const size = 256;
    const data = new Uint8Array(size * size * 4);
    for (let channel = 0; channel < 4; channel++) {
        for (let row = 0; row < size; row++) {
            for (let column = 0; column < size; column++) {
                let sum = 0;
                let amplitude = 0.55;
                for (let cells = 8; cells <= 128; cells *= 2) {
                    const x = (column / size) * cells + channel * 37.3;
                    const y = (row / size) * cells + channel * 11.7;
                    sum += noise(x, y, cells) * amplitude;
                    amplitude *= 0.6;
                }
                const value = Math.min(1, Math.max(0, 0.5 + sum * 0.55));
                data[(row * size + column) * 4 + channel] = Math.round(value * 255);
            }
        }
    }
    const texture = byteTexture(data, size, true);
    texture.wrapS = RepeatWrapping;
    texture.wrapT = RepeatWrapping;
    return texture;
}
