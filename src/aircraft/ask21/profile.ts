// Fuselage cross-sections of the ASK 21, shared by the airframe and the cockpit tub.
import { Vector3, BufferGeometry, BufferAttribute } from "three";

/** z, half width, bottom, waist (canopy sill), top. */
const TABLE: [number, number, number, number, number][] = [
    [-2.9, 0.012, -0.17, -0.155, -0.14],
    [-2.75, 0.14, -0.33, -0.15, -0.02],
    [-2.45, 0.24, -0.45, -0.08, 0.09],
    [-2.2, 0.29, -0.51, 0.04, 0.14],
    [-1.85, 0.34, -0.55, 0.07, 0.47],
    [-1.5, 0.36, -0.57, 0.1, 0.68],
    [-1.1, 0.37, -0.575, 0.12, 0.76],
    [-0.65, 0.37, -0.57, 0.14, 0.77],
    [-0.2, 0.36, -0.55, 0.17, 0.7],
    [0.2, 0.34, -0.52, 0.21, 0.56],
    [0.45, 0.32, -0.5, 0.23, 0.44],
    [1.1, 0.21, -0.33, 0.12, 0.35],
    [2.0, 0.12, -0.17, 0.05, 0.22],
    [3.5, 0.085, -0.08, 0.05, 0.17],
    [4.8, 0.065, -0.055, 0.06, 0.18],
    [5.15, 0.02, 0.03, 0.07, 0.11],
];

export const NOSE_Z = -2.9;
export const CANOPY_FRONT = -2.2;
export const CANOPY_REAR = 0.45;
export const BOOM_END = 5.15;

export interface Section {
    z: number;
    halfWidth: number;
    bottom: number;
    waist: number;
    top: number;
}

/** Monotone-friendly cubic through the table, so the lines stay smooth between stations. */
export function section(z: number): Section {
    let i = 0;
    while (i < TABLE.length - 2 && z > TABLE[i + 1][0]) i++;
    const [from, to] = [TABLE[i], TABLE[i + 1]];
    const span = to[0] - from[0];
    const t = Math.min(1, Math.max(0, (z - from[0]) / span));
    const value = (column: 1 | 2 | 3 | 4) => {
        const slope = (k: number) => {
            const low = TABLE[Math.max(0, k - 1)];
            const high = TABLE[Math.min(TABLE.length - 1, k + 1)];
            return (high[column] - low[column]) / (high[0] - low[0]);
        };
        return (
            from[column] * (2 * t ** 3 - 3 * t ** 2 + 1) +
            slope(i) * span * (t ** 3 - 2 * t ** 2 + t) +
            to[column] * (-2 * t ** 3 + 3 * t ** 2) +
            slope(i + 1) * span * (t ** 3 - t ** 2)
        );
    };
    return { z, halfWidth: value(1), bottom: value(2), waist: value(3), top: value(4) };
}

/** Point of a section; angle 0 is the right sill, +90 degrees the top, -90 the keel. */
export function sectionPoint(z: number, angle: number, scale = 1): Vector3 {
    const { halfWidth, bottom, waist, top } = section(z);
    const cos = Math.cos(angle);
    const sin = Math.sin(angle);
    const height = sin >= 0 ? top - waist : waist - bottom;
    const x = Math.sign(cos) * Math.abs(cos) ** 0.8 * halfWidth * scale;
    const y = waist + Math.sign(sin) * Math.abs(sin) ** 0.82 * height * scale;
    return new Vector3(x, y, z);
}

export function stations(from: number, to: number, step = 0.16): number[] {
    const count = Math.max(1, Math.ceil((to - from) / step));
    return Array.from({ length: count + 1 }, (_, i) => from + ((to - from) * i) / count);
}

/** Smooth sheet over the sections between two angles; faces outwards for rising angles. */
export function shell(
    zs: number[],
    fromAngle: number,
    toAngle: number,
    uvOf: (point: Vector3) => [number, number] = (point) => [point.z, point.y],
    scale = 1,
    around = 14
): BufferGeometry {
    const positions: number[] = [];
    const uvs: number[] = [];
    const indices: number[] = [];
    for (const z of zs) {
        for (let i = 0; i <= around; i++) {
            const point = sectionPoint(z, fromAngle + ((toAngle - fromAngle) * i) / around, scale);
            positions.push(point.x, point.y, point.z);
            uvs.push(...uvOf(point));
        }
    }
    const row = around + 1;
    for (let station = 0; station < zs.length - 1; station++) {
        for (let i = 0; i < around; i++) {
            const a = station * row + i;
            indices.push(a, a + 1, a + row, a + 1, a + row + 1, a + row);
        }
    }
    const geometry = new BufferGeometry();
    geometry.setAttribute("position", new BufferAttribute(new Float32Array(positions), 3));
    geometry.setAttribute("uv", new BufferAttribute(new Float32Array(uvs), 2));
    geometry.setIndex(indices);
    geometry.computeVertexNormals();
    return geometry;
}
