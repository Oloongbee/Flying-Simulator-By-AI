/** Deterministic 2D gradient noise used by terrain, cloud and texture generation. */

const PERMUTATION = new Uint8Array(512);
const GRADIENT_X = new Float32Array(256);
const GRADIENT_Y = new Float32Array(256);

/** mulberry32: small seeded generator returning values in [0, 1). */
export function createRandom(seed: number): () => number {
    let state = seed >>> 0;
    return () => {
        state = (state + 0x6d2b79f5) >>> 0;
        let mixed = Math.imul(state ^ (state >>> 15), 1 | state);
        mixed = (mixed + Math.imul(mixed ^ (mixed >>> 7), 61 | mixed)) ^ mixed;
        return ((mixed ^ (mixed >>> 14)) >>> 0) / 4294967296;
    };
}

{
    const random = createRandom(20261225);
    for (let i = 0; i < 256; i++) {
        PERMUTATION[i] = i;
        const angle = random() * Math.PI * 2;
        GRADIENT_X[i] = Math.cos(angle);
        GRADIENT_Y[i] = Math.sin(angle);
    }
    for (let i = 255; i > 0; i--) {
        const other = Math.floor(random() * (i + 1));
        const swap = PERMUTATION[i];
        PERMUTATION[i] = PERMUTATION[other];
        PERMUTATION[other] = swap;
    }
    for (let i = 0; i < 256; i++) PERMUTATION[256 + i] = PERMUTATION[i];
}

/** Perlin noise in about [-1, 1]. `period` (lattice units, up to 256) makes it tile. */
export function noise(x: number, y: number, period = 256): number {
    const floorX = Math.floor(x);
    const floorY = Math.floor(y);
    const localX = x - floorX;
    const localY = y - floorY;
    const x0 = ((floorX % period) + period) % period;
    const y0 = ((floorY % period) + period) % period;
    const x1 = (x0 + 1) % period;
    const y1 = (y0 + 1) % period;
    const h00 = PERMUTATION[PERMUTATION[x0] + y0];
    const h10 = PERMUTATION[PERMUTATION[x1] + y0];
    const h01 = PERMUTATION[PERMUTATION[x0] + y1];
    const h11 = PERMUTATION[PERMUTATION[x1] + y1];
    const n00 = GRADIENT_X[h00] * localX + GRADIENT_Y[h00] * localY;
    const n10 = GRADIENT_X[h10] * (localX - 1) + GRADIENT_Y[h10] * localY;
    const n01 = GRADIENT_X[h01] * localX + GRADIENT_Y[h01] * (localY - 1);
    const n11 = GRADIENT_X[h11] * (localX - 1) + GRADIENT_Y[h11] * (localY - 1);
    const fadeX = localX * localX * localX * (localX * (localX * 6 - 15) + 10);
    const fadeY = localY * localY * localY * (localY * (localY * 6 - 15) + 10);
    const top = n00 + (n10 - n00) * fadeX;
    const bottom = n01 + (n11 - n01) * fadeX;
    return (top + (bottom - top) * fadeY) * 1.41;
}

/** Fractal sum, normalised to about [-1, 1]. */
export function fbm(x: number, y: number, octaves: number): number {
    let sum = 0;
    let amplitude = 0.5;
    let frequency = 1;
    for (let octave = 0; octave < octaves; octave++) {
        sum += noise(x * frequency + octave * 17.3, y * frequency + octave * 9.1) * amplitude;
        amplitude *= 0.5;
        frequency *= 2.03;
    }
    return sum / (1 - amplitude * 2);
}

/** Ridged multifractal in about [0, 1]: sharp crests, smoother valley floors. */
export function ridged(x: number, y: number, octaves: number): number {
    let sum = 0;
    let amplitude = 0.55;
    let frequency = 1;
    let weight = 1;
    for (let octave = 0; octave < octaves; octave++) {
        let signal = 1 - Math.abs(noise(x * frequency + octave * 5.7, y * frequency + 31.4));
        signal *= signal * weight;
        weight = Math.min(1, signal * 1.8);
        sum += signal * amplitude;
        amplitude *= 0.5;
        frequency *= 2.07;
    }
    return Math.min(1, sum);
}

export function smoothstep(edge0: number, edge1: number, value: number): number {
    const t = Math.min(1, Math.max(0, (value - edge0) / (edge1 - edge0)));
    return t * t * (3 - 2 * t);
}

export function lerp(from: number, to: number, t: number): number {
    return from + (to - from) * t;
}
