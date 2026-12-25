/** Deterministic hash of two integers and a salt, in 0 … 1. */
export function hash(x: number, z: number, salt = 0): number {
    let value =
        Math.imul(x | 0, 374761393) ^ Math.imul(z | 0, 668265263) ^ Math.imul(salt, 1442695041);
    value = Math.imul(value ^ (value >>> 13), 1274126177);
    return ((value ^ (value >>> 16)) >>> 0) / 4294967296;
}

export function createRandom(seed: number): () => number {
    let index = 0;
    return () => hash(seed, index++, 7);
}
