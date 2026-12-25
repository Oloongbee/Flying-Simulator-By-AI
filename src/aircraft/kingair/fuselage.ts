// Fuselage skin as a superellipse grid; the cockpit windows are cut into it as glass cells.
import { BufferAttribute, BufferGeometry, Group, Mesh, Vector3 } from "three";
import { LIVERY, type Materials } from "./paint.ts";

/** z, half width, bottom, top. */
const PROFILE = [
    [-5.6, 0.015, -0.15, -0.11],
    [-5.45, 0.14, -0.26, -0.01],
    [-5.1, 0.31, -0.4, 0.13],
    [-4.6, 0.48, -0.53, 0.26],
    [-4.08, 0.63, -0.62, 0.37],
    [-3.7, 0.69, -0.66, 0.63],
    [-3.32, 0.73, -0.68, 0.86],
    [-2.8, 0.75, -0.7, 0.92],
    [-2.4, 0.75, -0.7, 0.93],
    [1.4, 0.75, -0.7, 0.93],
    [3.0, 0.66, -0.55, 0.9],
    [4.5, 0.48, -0.29, 0.83],
    [6.0, 0.31, 0.02, 0.75],
    [7.4, 0.15, 0.3, 0.66],
    [8.2, 0.015, 0.48, 0.54],
];
const STATIONS = [
    -5.6, -5.52, -5.4, -5.1, -4.6, -4.08, -4.0, -3.7, -3.38, -3.3, -3.22, -2.84, -2.74, -2.48, -2.4,
    -1.4, 0, 1.4, 2.2, 3.0, 3.8, 4.5, 5.3, 6.0, 6.7, 7.4, 7.9, 8.2,
];
const ANGLES = [-90, -75, -60, -45, -30, -16, -4, 7, 18, 28, 40, 52, 64, 76, 85, 90];

/** Glass cells as [z from, z to, angle from, angle to]. */
const WINDOWS = [
    [-4.0, -3.38, 40, 85],
    [-3.3, -2.84, 18, 52],
    [-2.74, -2.48, 18, 52],
];

function section(z: number): [number, number, number] {
    let i = 1;
    while (i < PROFILE.length - 1 && PROFILE[i][0] < z) i++;
    const [from, to] = [PROFILE[i - 1], PROFILE[i]];
    const t = (z - from[0]) / (to[0] - from[0]);
    const mix = (k: number) => from[k] + (to[k] - from[k]) * t;
    return [mix(1), mix(2), mix(3)];
}

export function skinPoint(z: number, angle: number, side: number): Vector3 {
    const [halfWidth, bottom, top] = section(z);
    const turn = (angle * Math.PI) / 180;
    const bend = (value: number) => Math.sign(value) * Math.abs(value) ** (2 / 2.4);
    const x = angle === 90 || angle === -90 ? 0 : side * halfWidth * bend(Math.cos(turn));
    return new Vector3(x, (top + bottom) / 2 + ((top - bottom) / 2) * bend(Math.sin(turn)), z);
}

/** Smooth normals that do not crease along the top and bottom centreline. */
function skinNormal(z: number, angle: number, side: number): Vector3 {
    const around = skinPoint(z, Math.min(90, angle + 2), side).sub(
        skinPoint(z, Math.max(-90, angle - 2), side)
    );
    const along = skinPoint(Math.min(8.2, z + 0.05), angle, side).sub(
        skinPoint(Math.max(-5.6, z - 0.05), angle, side)
    );
    const normal = along.cross(around).multiplyScalar(-side);
    if (angle === 90 || angle === -90) normal.x = 0;
    return normal.normalize();
}

function skin(zFrom: number, zTo: number, glass: boolean): BufferGeometry {
    const positions: number[] = [];
    const normals: number[] = [];
    const uvs: number[] = [];
    const stations = STATIONS.filter((z) => z >= zFrom && z <= zTo);
    for (let station = 0; station < stations.length - 1; station++) {
        for (let cell = 0; cell < ANGLES.length - 1; cell++) {
            const [z0, z1] = [stations[station], stations[station + 1]];
            const [a0, a1] = [ANGLES[cell], ANGLES[cell + 1]];
            const window = WINDOWS.some(
                ([from, to, low, high]) => z0 >= from && z1 <= to && a0 >= low && a1 <= high
            );
            if (window !== glass) continue;
            for (const side of [-1, 1]) {
                const corners = [
                    [z0, a0],
                    [z1, a0],
                    [z1, a1],
                    [z0, a1],
                ];
                const order = side > 0 ? [0, 2, 1, 0, 3, 2] : [0, 1, 2, 0, 2, 3];
                for (const index of order) {
                    const [z, angle] = corners[index];
                    const point = skinPoint(z, angle, side);
                    positions.push(point.x, point.y, point.z);
                    normals.push(...skinNormal(z, angle, side).toArray());
                    const along = (z - LIVERY.zMin) / (LIVERY.zMax - LIVERY.zMin);
                    const up = (point.y - LIVERY.yMin) / (LIVERY.yMax - LIVERY.yMin);
                    uvs.push(side < 0 ? along : 1 - along, (side < 0 ? 0.5 : 0) + up * 0.5);
                }
            }
        }
    }
    const geometry = new BufferGeometry();
    geometry.setAttribute("position", new BufferAttribute(new Float32Array(positions), 3));
    geometry.setAttribute("normal", new BufferAttribute(new Float32Array(normals), 3));
    geometry.setAttribute("uv", new BufferAttribute(new Float32Array(uvs), 2));
    return geometry;
}

/** `front` surrounds the flight deck and is hidden from the pilot's eye. */
export function buildFuselage(materials: Materials) {
    const front = new Group();
    front.add(
        new Mesh(skin(-5.6, -2.4, false), materials.livery),
        new Mesh(skin(-5.6, -2.4, true), materials.glass)
    );
    const rear = new Mesh(skin(-2.4, 8.2, false), materials.livery);
    for (const mesh of [...front.children, rear]) mesh.castShadow = mesh.receiveShadow = true;
    return { front, rear };
}
