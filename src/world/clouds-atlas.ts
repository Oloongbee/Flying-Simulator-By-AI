/** 2 x 2 atlas of noise-shaped cumulus puffs. R: baked brightness, A: density. */
import { DataTexture, LinearFilter, LinearMipmapLinearFilter, RGBAFormat } from "three";
import { fbm, smoothstep } from "./noise";

const TILE = 256;

export function createCloudAtlas(): DataTexture {
    const size = TILE * 2;
    const data = new Uint8Array(size * size * 4);
    const density = new Float32Array(TILE * TILE);
    for (let variant = 0; variant < 4; variant++) {
        for (let row = 0; row < TILE; row++) {
            for (let column = 0; column < TILE; column++) {
                const x = (column / (TILE - 1)) * 2 - 1;
                const y = (row / (TILE - 1)) * 2 - 1;
                const seed = variant * 13.7;
                const billow =
                    Math.abs(fbm(x * 2.6 + seed, y * 2.6, 3)) * 1.1 +
                    fbm(x * 6 + seed, y * 6 + 4, 4) * 0.45;
                const shape = 1 - Math.hypot(x, y * 1.08) * 1.3 + billow * 0.75 - 0.08;
                const edge = 1 - smoothstep(0.72, 0.98, Math.hypot(x, y));
                density[row * TILE + column] = smoothstep(0.02, 0.5, shape) * edge;
            }
        }
        for (let row = 0; row < TILE; row++) {
            for (let column = 0; column < TILE; column++) {
                const here = density[row * TILE + column];
                const above = density[Math.min(TILE - 1, row + 14) * TILE + column];
                const lumps = fbm((column / TILE) * 9 + variant * 5, (row / TILE) * 9, 4);
                const bright = 0.8 + (here - above) * 0.45 + lumps * 0.35;
                const target =
                    (((variant >> 1) * TILE + row) * size + (variant & 1) * TILE + column) * 4;
                data[target] = Math.round(Math.min(1, Math.max(0, bright)) * 255);
                data[target + 3] = Math.round(here * 255);
            }
        }
    }
    const texture = new DataTexture(data, size, size, RGBAFormat);
    texture.magFilter = LinearFilter;
    texture.minFilter = LinearMipmapLinearFilter;
    texture.generateMipmaps = true;
    texture.needsUpdate = true;
    return texture;
}
