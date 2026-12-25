import { CanvasTexture, NoColorSpace, RepeatWrapping, SRGBColorSpace, Texture } from "three";

export function createCanvas(
    width: number,
    height: number
): [HTMLCanvasElement, CanvasRenderingContext2D] {
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    return [canvas, canvas.getContext("2d") as CanvasRenderingContext2D];
}

export function colorTexture(canvas: HTMLCanvasElement): CanvasTexture {
    const texture = new CanvasTexture(canvas);
    texture.colorSpace = SRGBColorSpace;
    texture.anisotropy = 8;
    return texture;
}

/** Deterministic pseudo random generator so the wear pattern is the same on every start. */
export function seededRandom(seed: number): () => number {
    let value = seed;
    return () => {
        value = (value * 16807) % 2147483647;
        return value / 2147483647;
    };
}

/** Tileable value noise height field, several octaves. */
function heightField(size: number, cells: number, octaves: number, seed: number): Float32Array {
    const random = seededRandom(seed);
    const heights = new Float32Array(size * size);
    for (let octave = 0; octave < octaves; octave++) {
        const count = cells << octave;
        const lattice = Float32Array.from({ length: count * count }, random);
        const amplitude = 0.55 ** octave;
        for (let y = 0; y < size; y++) {
            for (let x = 0; x < size; x++) {
                const latticeX = (x / size) * count;
                const latticeY = (y / size) * count;
                const column = Math.floor(latticeX);
                const row = Math.floor(latticeY);
                const blendX = (latticeX - column) ** 2 * (3 - 2 * (latticeX - column));
                const blendY = (latticeY - row) ** 2 * (3 - 2 * (latticeY - row));
                const at = (i: number, j: number) => lattice[(j % count) * count + (i % count)];
                const top = at(column, row) * (1 - blendX) + at(column + 1, row) * blendX;
                const bottom =
                    at(column, row + 1) * (1 - blendX) + at(column + 1, row + 1) * blendX;
                heights[y * size + x] += amplitude * (top * (1 - blendY) + bottom * blendY);
            }
        }
    }
    return heights;
}

export interface SurfaceMaps {
    normalMap: Texture;
    roughnessMap: Texture;
}

/** Procedural normal and roughness pair for a worn surface. */
export function surfaceMaps(
    cells: number,
    octaves: number,
    bump: number,
    seed: number
): SurfaceMaps {
    const size = 256;
    const heights = heightField(size, cells, octaves, seed);
    const wear = heightField(size, 4, 4, seed + 11);
    const [normalCanvas, normalContext] = createCanvas(size, size);
    const [roughCanvas, roughContext] = createCanvas(size, size);
    const normal = normalContext.createImageData(size, size);
    const rough = roughContext.createImageData(size, size);
    const at = (x: number, y: number) => heights[((y + size) % size) * size + ((x + size) % size)];
    for (let y = 0; y < size; y++) {
        for (let x = 0; x < size; x++) {
            const slopeX = (at(x - 1, y) - at(x + 1, y)) * bump;
            const slopeY = (at(x, y + 1) - at(x, y - 1)) * bump;
            const length = Math.hypot(slopeX, slopeY, 1);
            const offset = (y * size + x) * 4;
            normal.data[offset] = (slopeX / length) * 127 + 128;
            normal.data[offset + 1] = (slopeY / length) * 127 + 128;
            normal.data[offset + 2] = (1 / length) * 127 + 128;
            normal.data[offset + 3] = 255;
            const gloss = Math.min(255, Math.max(0, 255 - (wear[y * size + x] - 0.7) * 130));
            rough.data[offset] = rough.data[offset + 1] = rough.data[offset + 2] = gloss;
            rough.data[offset + 3] = 255;
        }
    }
    normalContext.putImageData(normal, 0, 0);
    roughContext.putImageData(rough, 0, 0);
    const wrap = (canvas: HTMLCanvasElement) => {
        const texture = new CanvasTexture(canvas);
        texture.colorSpace = NoColorSpace;
        texture.wrapS = texture.wrapT = RepeatWrapping;
        texture.anisotropy = 4;
        return texture;
    };
    return { normalMap: wrap(normalCanvas), roughnessMap: wrap(roughCanvas) };
}
