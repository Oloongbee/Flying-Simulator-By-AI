// Fuselage loft: superellipse cross sections with window openings cut along sill and head lines.
import { CatmullRomCurve3, Group, Mesh, TubeGeometry, Vector3, type BufferGeometry } from "three";
import { indexedGeometry, loft, mergedMesh } from "./geometry.ts";
import type { Materials } from "./materials.ts";
import { LIVERY_BOUNDS } from "./textures.ts";

/** z, top y, bottom y, half width, superellipse exponent top, exponent bottom. */
const STATIONS = [
    [-2.05, 0.035, -0.355, 0.27, 2.4, 2.4],
    [-2.0, 0.055, -0.43, 0.36, 2.5, 2.6],
    [-1.85, 0.074, -0.5, 0.45, 2.6, 2.8],
    [-1.6, 0.092, -0.545, 0.51, 2.7, 3.0],
    [-1.05, 0.12, -0.6, 0.548, 2.8, 3.2],
    [-1.0, 0.15, -0.61, 0.55, 2.8, 3.3],
    [-0.72, 0.392, -0.64, 0.558, 2.7, 3.4],
    [-0.42, 0.61, -0.66, 0.565, 3.0, 3.6],
    [-0.1, 0.658, -0.68, 0.565, 3.8, 3.6],
    [0.55, 0.668, -0.68, 0.565, 3.8, 3.6],
    [1.25, 0.63, -0.65, 0.54, 3.4, 3.4],
    [1.9, 0.41, -0.56, 0.44, 2.6, 3.0],
    [2.7, 0.31, -0.41, 0.31, 2.4, 2.7],
    [3.7, 0.25, -0.23, 0.2, 2.4, 2.4],
    [4.7, 0.2, -0.07, 0.11, 2.2, 2.2],
    [5.5, 0.17, 0.05, 0.028, 2, 2],
];

/** z, window sill y, window head y. */
const WINDOW_LINES = [
    [-2.05, 0.1, 0.11],
    [-1.05, 0.11, 0.12],
    [-0.72, 0.125, 0.3],
    [-0.42, 0.13, 0.49],
    [0.5, 0.125, 0.505],
    [1.22, 0.17, 0.46],
    [1.34, 0.19, 0.45],
    [1.9, 0.33, 0.39],
    [5.5, 0.34, 0.39],
];

/** Openings: z range and whether the glass continues over the roof. */
const WINDOWS = [
    { from: -1.0, to: -0.43, overTop: true },
    { from: -0.36, to: 0.48, overTop: false },
    { from: 0.58, to: 1.2, overTop: false },
    { from: 1.33, to: 1.86, overTop: true },
];

const LOWER = 16;
const MIDDLE = 8;
const UPPER = 10;
const HALF = LOWER + MIDDLE + UPPER;
const RING = HALF * 2;

function smoothAt(table: number[][], z: number, column: number, smooth: boolean): number {
    let i = 0;
    while (i < table.length - 2 && z > table[i + 1][0]) i++;
    const span = table[i + 1][0] - table[i][0];
    const t = Math.min(1, Math.max(0, (z - table[i][0]) / span));
    const from = table[i][column];
    const to = table[i + 1][column];
    if (!smooth) return from + (to - from) * t;
    // Monotone cubic Hermite (no overshoot at the windscreen break).
    const slope = (k: number) =>
        (table[k + 1][column] - table[k][column]) / (table[k + 1][0] - table[k][0]);
    const tangent = (k: number) => {
        if (k === 0 || k === table.length - 1) return slope(Math.min(k, table.length - 2));
        const before = slope(k - 1);
        const after = slope(k);
        return before * after <= 0 ? 0 : (2 * before * after) / (before + after);
    };
    const t2 = t * t;
    const t3 = t2 * t;
    return (
        from * (2 * t3 - 3 * t2 + 1) +
        span * tangent(i) * (t3 - 2 * t2 + t) +
        to * (-2 * t3 + 3 * t2) +
        span * tangent(i + 1) * (t3 - t2)
    );
}

function section(z: number) {
    const [top, bottom, width, nTop, nBottom] = [1, 2, 3, 4, 5].map((column) =>
        smoothAt(STATIONS, z, column, true)
    );
    const middle = (top + bottom) / 2 - 0.04 * (top - bottom);
    return { top, bottom, width, nTop, nBottom, middle };
}

type Section = ReturnType<typeof section>;

/** Point of the right half at parameter angle (-PI/2 bottom … PI/2 top). */
function pointAt(shape: Section, z: number, angle: number): Vector3 {
    const sine = Math.sin(angle);
    const upper = sine >= 0;
    const power = 2 / (upper ? shape.nTop : shape.nBottom);
    const height = upper ? shape.top - shape.middle : shape.middle - shape.bottom;
    const x = shape.width * Math.abs(Math.cos(angle)) ** power;
    const y = shape.middle + Math.sign(sine) * height * Math.abs(sine) ** power;
    return new Vector3(x, y, z);
}

function angleAt(shape: Section, y: number): number {
    const upper = y >= shape.middle;
    const height = upper ? shape.top - shape.middle : shape.middle - shape.bottom;
    const ratio = Math.min(1, Math.abs(y - shape.middle) / height);
    return (upper ? 1 : -1) * Math.asin(ratio ** ((upper ? shape.nTop : shape.nBottom) / 2));
}

/** Full ring: right half bottom to top, then left half top to bottom. */
function ringAt(z: number): Vector3[] {
    const shape = section(z);
    const sill = Math.min(smoothAt(WINDOW_LINES, z, 1, false), shape.top - 0.004);
    const head = Math.min(Math.max(smoothAt(WINDOW_LINES, z, 2, false), sill), shape.top - 0.002);
    const breaks = [-Math.PI / 2, angleAt(shape, sill), angleAt(shape, head), Math.PI / 2];
    const half: Vector3[] = [];
    [LOWER, MIDDLE, UPPER].forEach((count, part) => {
        for (let i = 0; i < count; i++) {
            const angle = breaks[part] + ((breaks[part + 1] - breaks[part]) * i) / count;
            half.push(pointAt(shape, z, angle));
        }
    });
    half.push(pointAt(shape, z, Math.PI / 2));
    half[0].x = 0;
    half[HALF].x = 0;
    const mirrored = half
        .slice(1, HALF)
        .reverse()
        .map((p) => new Vector3(-p.x, p.y, p.z));
    return [...half, ...mirrored];
}

function stationList(): number[] {
    const keys = [
        ...STATIONS.map((row) => row[0]),
        ...WINDOW_LINES.map((row) => row[0]),
        ...WINDOWS.flatMap((w) => [w.from, w.to]),
    ];
    const sorted = [...new Set(keys)].sort((a, b) => a - b);
    const result: number[] = [];
    for (let i = 0; i < sorted.length - 1; i++) {
        const steps = Math.ceil((sorted[i + 1] - sorted[i]) / 0.14);
        for (let k = 0; k < steps; k++) {
            result.push(sorted[i] + ((sorted[i + 1] - sorted[i]) * k) / steps);
        }
    }
    result.push(sorted[sorted.length - 1]);
    return result;
}

/** True when the cell of the right half (index 0 … HALF-1) between two stations is glass. */
function isGlass(z: number, halfCell: number): boolean {
    if (halfCell < LOWER) return false;
    return WINDOWS.some((w) => z > w.from && z < w.to && (w.overTop || halfCell < LOWER + MIDDLE));
}

function ringNormals(rings: Vector3[][]): Vector3[][] {
    const normals = rings.map((ring) => ring.map(() => new Vector3()));
    const edge = new Vector3();
    const other = new Vector3();
    const face = new Vector3();
    for (let station = 0; station < rings.length - 1; station++) {
        for (let i = 0; i < RING; i++) {
            const corners = [
                [station, i],
                [station, (i + 1) % RING],
                [station + 1, (i + 1) % RING],
                [station + 1, i],
            ];
            const [a, b, c, d] = corners.map(([s, k]) => rings[s][k]);
            face.crossVectors(edge.subVectors(c, a), other.subVectors(d, b));
            for (const [s, k] of corners) normals[s][k].add(face);
        }
    }
    normals.forEach((ring, station) =>
        ring.forEach((normal, i) => {
            normal.normalize();
            // Outward check against the radial direction from the section centre line.
            const point = rings[station][i];
            const centre = section(point.z).middle;
            if (normal.x * point.x + normal.y * (point.y - centre) < 0) normal.negate();
        })
    );
    return normals;
}

function liveryUv(point: Vector3, rightSide: boolean): [number, number] {
    const { zMin, zMax, yMin, yMax } = LIVERY_BOUNDS;
    const u = (point.z - zMin) / (zMax - zMin);
    const v = Math.min(0.998, Math.max(0.002, (point.y - yMin) / (yMax - yMin)));
    return rightSide ? [1 - u, v / 2] : [u, 0.5 + v / 2];
}

/** Collects the grid cells accepted by `keep` into one geometry, shrunk inwards by `inset`. */
function cells(
    rings: Vector3[][],
    normals: Vector3[][],
    zs: number[],
    keep: (glass: boolean) => boolean,
    inset: number
): BufferGeometry {
    const positions: number[] = [];
    const normalList: number[] = [];
    const uvs: number[] = [];
    const indices: number[] = [];
    for (const rightSide of [true, false]) {
        const offset = rightSide ? 0 : HALF;
        const base = positions.length / 3;
        rings.forEach((ring, station) => {
            for (let k = 0; k <= HALF; k++) {
                const i = (offset + k) % RING;
                const normal = normals[station][i];
                const point = ring[i].clone().addScaledVector(normal, -inset);
                positions.push(point.x, point.y, point.z);
                normalList.push(normal.x, normal.y, normal.z);
                uvs.push(...liveryUv(ring[i], rightSide));
            }
        });
        for (let station = 0; station < rings.length - 1; station++) {
            const z = (zs[station] + zs[station + 1]) / 2;
            for (let k = 0; k < HALF; k++) {
                const halfCell = rightSide ? k : HALF - 1 - k;
                if (!keep(isGlass(z, halfCell))) continue;
                const a = base + station * (HALF + 1) + k;
                const b = a + HALF + 1;
                indices.push(a, a + 1, b, a + 1, b + 1, b);
            }
        }
    }
    const geometry = indexedGeometry(positions, normalList, uvs, indices);
    orientOutwards(geometry);
    return geometry;
}

/** Makes triangle winding agree with the stored vertex normals. */
function orientOutwards(geometry: BufferGeometry): void {
    const position = geometry.getAttribute("position");
    const normal = geometry.getAttribute("normal");
    const index = geometry.getIndex()!;
    const a = new Vector3();
    const b = new Vector3();
    const c = new Vector3();
    const stored = new Vector3();
    for (let i = 0; i < index.count; i += 3) {
        const ids = [index.getX(i), index.getX(i + 1), index.getX(i + 2)];
        a.fromBufferAttribute(position, ids[0]);
        b.fromBufferAttribute(position, ids[1]).sub(a);
        c.fromBufferAttribute(position, ids[2]).sub(a);
        stored.set(0, 0, 0);
        for (const id of ids) stored.add(a.fromBufferAttribute(normal, id));
        if (b.cross(c).dot(stored) < 0) {
            index.setX(i + 1, ids[2]);
            index.setX(i + 2, ids[1]);
        }
    }
}

/** Dark rubber seals running round every opening. */
function windowSeals(): BufferGeometry[] {
    const parts: BufferGeometry[] = [];
    const tube = (points: Vector3[], radius: number) =>
        parts.push(
            new TubeGeometry(
                new CatmullRomCurve3(points, false, "catmullrom", 0.1),
                points.length * 2,
                radius,
                5
            )
        );
    for (const window of WINDOWS) {
        const top = window.overTop ? HALF : LOWER + MIDDLE;
        const inner = stationList().filter((z) => z > window.from && z < window.to);
        const zs = [window.from, ...inner, window.to];
        for (const side of [1, -1]) {
            const at = (z: number, k: number) => {
                const point = ringAt(z)[k];
                point.x *= side;
                return point;
            };
            tube(
                zs.map((z) => at(z, LOWER)),
                0.007
            );
            if (!window.overTop)
                tube(
                    zs.map((z) => at(z, top)),
                    0.007
                );
            for (const z of [window.from, window.to]) {
                const edge = Array.from({ length: top - LOWER + 1 }, (_, i) => at(z, LOWER + i));
                tube(edge, 0.007);
            }
        }
    }
    return parts;
}

export function buildFuselage(materials: Materials) {
    const zs = stationList();
    const rings = zs.map(ringAt);
    const normals = ringNormals(rings);

    const shell = new Mesh(
        cells(rings, normals, zs, (glass) => !glass, 0),
        materials.livery
    );
    shell.castShadow = true;
    shell.receiveShadow = true;
    const lining = new Mesh(shell.geometry, materials.lining);
    lining.receiveShadow = true;
    const glass = new Mesh(
        cells(rings, normals, zs, (isWindow) => isWindow, 0.006),
        materials.glass
    );
    glass.renderOrder = 2;

    // Nose and tail closures with a soft rounded lip.
    const lip = (ring: Vector3[], scale: number, z: number) => {
        const centre = section(ring[0].z).middle;
        return ring.map((p) => new Vector3(p.x * scale, centre + (p.y - centre) * scale, z));
    };
    const closed = (ring: Vector3[]) => [...ring, ring[0].clone()];
    const nose = loft([lip(rings[0], 0.9, -2.075), rings[0]].map(closed), (p) =>
        liveryUv(p, p.x > 0)
    );
    const tail = loft(
        [rings[rings.length - 1], lip(rings[rings.length - 1], 0.4, 5.53)].map(closed),
        (p) => liveryUv(p, p.x > 0)
    );

    const group = new Group();
    group.add(shell, lining, glass, mergedMesh([nose, tail], materials.navy));
    group.add(mergedMesh(windowSeals(), materials.dark));

    // Firewall and aft cabin bulkhead close the cabin when seen from inside.
    const bulkheads = [-1.052, 1.95].map((z) =>
        loft([closed(lip(ringAt(z), 0.985, z)), closed(lip(ringAt(z), 0.985, z + 0.004))])
    );
    group.add(mergedMesh(bulkheads, materials.bulkhead));
    return { group, lining };
}
