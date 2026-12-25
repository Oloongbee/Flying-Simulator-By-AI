// Fuselage shell, cockpit windows, tail cone outlet and belly fairing.
import { BufferAttribute, BufferGeometry, CylinderGeometry, Vector3 } from "three";
import { loft } from "../exterior/geometry.ts";
import type { Materials } from "./materials.ts";
import type { Layer, Rig } from "./rig.ts";
import type { AirlinerConfig, BodyStation, WindowPoint } from "./types.ts";

const AROUND = 22;
const SUBDIVISIONS = 3;
const DEGREES = Math.PI / 180;

/** Smooth interpolation of the station table at longitudinal position z. */
export function stationAt(stations: BodyStation[], z: number): BodyStation {
    let i = 0;
    while (i < stations.length - 2 && stations[i + 1][0] < z) i++;
    const a = stations[i];
    const b = stations[i + 1];
    const step = b[0] - a[0];
    const t = Math.min(1, Math.max(0, (z - a[0]) / step));
    const value = (k: number) => {
        const secant = (b[k] - a[k]) / step;
        const slope = (p: BodyStation, q: BodyStation, r: BodyStation) => {
            const before = (q[k] - p[k]) / (q[0] - p[0]);
            const after = (r[k] - q[k]) / (r[0] - q[0]);
            // Harmonic mean keeps the curve free of overshoot.
            return before * after > 0 ? (2 * before * after) / (before + after) : 0;
        };
        const start = i > 0 ? slope(stations[i - 1], a, b) : secant * 2;
        const end = i + 2 < stations.length ? slope(a, b, stations[i + 2]) : secant;
        return (
            a[k] * (2 * t ** 3 - 3 * t ** 2 + 1) +
            start * step * (t ** 3 - 2 * t ** 2 + t) +
            b[k] * (-2 * t ** 3 + 3 * t ** 2) +
            end * step * (t ** 3 - t ** 2)
        );
    };
    return [z, value(1), value(2), value(3), value(4)];
}

/** Point on the skin; angle 0 is the crown, pi the keel, side +1 right. */
function skinPoint(stations: BodyStation[], z: number, angle: number, side: number): Vector3 {
    const [, halfWidth, top, bottom, widest] = stationAt(stations, z);
    const cosine = Math.cos(angle);
    const y = widest + cosine * (cosine > 0 ? top - widest : widest - bottom);
    return new Vector3(side * halfWidth * Math.sin(angle), y, z);
}

function shell(config: AirlinerConfig, zs: number[], side: number): BufferGeometry {
    const { yMin, yMax } = config.livery;
    const zMin = config.fuselage[0][0];
    const zMax = config.fuselage[config.fuselage.length - 1][0];
    const positions: number[] = [];
    const uvs: number[] = [];
    const indices: number[] = [];
    for (const z of zs) {
        for (let i = 0; i <= AROUND; i++) {
            const point = skinPoint(config.fuselage, z, (i / AROUND) * Math.PI, side);
            positions.push(point.x, point.y, point.z);
            const u = (z - zMin) / (zMax - zMin);
            const v = Math.min(1, Math.max(0, (point.y - yMin) / (yMax - yMin)));
            uvs.push(side < 0 ? u : 1 - u, (v + (side < 0 ? 1 : 0)) / 2);
        }
    }
    for (let ring = 0; ring < zs.length - 1; ring++) {
        for (let i = 0; i < AROUND; i++) {
            const a = ring * (AROUND + 1) + i;
            const b = a + AROUND + 1;
            if (side < 0) indices.push(a, a + 1, b, a + 1, b + 1, b);
            else indices.push(a, b, a + 1, a + 1, b, b + 1);
        }
    }
    const geometry = new BufferGeometry();
    geometry.setAttribute("position", new BufferAttribute(new Float32Array(positions), 3));
    geometry.setAttribute("uv", new BufferAttribute(new Float32Array(uvs), 2));
    geometry.setIndex(indices);
    geometry.computeVertexNormals();
    // The two halves meet in the symmetry plane: flatten the normals there to hide the seam.
    const normals = geometry.getAttribute("normal");
    const normal = new Vector3();
    for (let i = 0; i < normals.count; i++) {
        const column = i % (AROUND + 1);
        if (column !== 0 && column !== AROUND) continue;
        normal.fromBufferAttribute(normals, i).setX(0).normalize();
        normals.setXYZ(i, normal.x, normal.y, normal.z);
    }
    return geometry;
}

/** Window pane hugging the skin, built as a subdivided fan over its outline. */
function pane(
    stations: BodyStation[],
    outline: WindowPoint[],
    side: number,
    grow: number,
    lift: number
): BufferGeometry {
    const centre = outline.reduce(
        (sum, [z, angle]) => [sum[0] + z / outline.length, sum[1] + angle / outline.length],
        [0, 0]
    );
    const corners = outline.map(([z, angle]): WindowPoint => [
        centre[0] + (z - centre[0]) * grow,
        centre[1] + (angle - centre[1]) * grow,
    ]);
    const steps = 6;
    const positions: number[] = [];
    const surfacePoint = (z: number, angle: number) => {
        const point = skinPoint(stations, z, Math.max(0.6, angle) * DEGREES, side);
        const [, , top, bottom, widest] = stationAt(stations, z);
        const axis = new Vector3(0, Math.min(widest, (top + bottom) / 2), z + 0.6);
        return point.addScaledVector(point.clone().sub(axis).normalize(), lift);
    };
    corners.forEach((first, index) => {
        const second = corners[(index + 1) % corners.length];
        const at = (i: number, j: number) => {
            const u = i / steps;
            const v = j / steps;
            return surfacePoint(
                centre[0] + (first[0] - centre[0]) * u + (second[0] - centre[0]) * v,
                centre[1] + (first[1] - centre[1]) * u + (second[1] - centre[1]) * v
            );
        };
        const push = (a: Vector3, b: Vector3, c: Vector3) => {
            const outward = new Vector3().subVectors(b, a).cross(c.clone().sub(a));
            const [p, q] = outward.x * side + outward.y - outward.z > 0 ? [b, c] : [c, b];
            positions.push(...a.toArray(), ...p.toArray(), ...q.toArray());
        };
        for (let i = 0; i < steps; i++) {
            for (let j = 0; j < steps - i; j++) {
                push(at(i, j), at(i + 1, j), at(i, j + 1));
                if (i + j < steps - 1) push(at(i + 1, j), at(i + 1, j + 1), at(i, j + 1));
            }
        }
    });
    const geometry = new BufferGeometry();
    geometry.setAttribute("position", new BufferAttribute(new Float32Array(positions), 3));
    geometry.setAttribute(
        "uv",
        new BufferAttribute(new Float32Array((positions.length / 3) * 2), 2)
    );
    geometry.computeVertexNormals();
    return geometry;
}

export function buildBody(rig: Rig, materials: Materials, config: AirlinerConfig): void {
    const stations = config.fuselage;
    const zs: number[] = [];
    for (let i = 0; i < stations.length - 1; i++) {
        const [from, to] = [stations[i][0], stations[i + 1][0]];
        const count = Math.max(1, Math.min(SUBDIVISIONS, Math.round((to - from) / 0.25)));
        for (let k = 0; k < count; k++) zs.push(from + ((to - from) * k) / count);
    }
    zs.push(stations[stations.length - 1][0]);
    zs.push(config.insideCut);
    zs.sort((a, b) => a - b);
    const cut = zs.indexOf(config.insideCut);
    const sections: [number[], Layer][] = [
        [zs.slice(0, cut + 1), "nose"],
        [zs.slice(cut), "body"],
    ];
    for (const [part, layer] of sections) {
        for (const side of [-1, 1]) {
            rig.add(shell(config, part, side), materials.livery, undefined, { layer });
        }
    }

    for (const outline of config.cockpitWindows) {
        for (const side of [-1, 1]) {
            const frame = pane(stations, outline, side, 1.13, 0.012);
            rig.add(frame, materials.parts, undefined, { layer: "nose", colour: 0x22262b });
            rig.add(pane(stations, outline, side, 1, 0.028), materials.glass, undefined, {
                layer: "nose",
            });
        }
    }

    const [z, halfWidth, top, bottom] = stations[stations.length - 1];
    const outlet = new CylinderGeometry(halfWidth * 0.72, halfWidth * 0.8, 0.25, 16)
        .rotateX(Math.PI / 2)
        .scale(1, (top - bottom) / (2 * halfWidth), 1)
        .translate(0, (top + bottom) / 2, z + 0.05);
    rig.add(outlet, materials.parts, undefined, { colour: 0x2a2826 });

    const fairing = config.bellyFairing;
    const rings = Array.from({ length: 17 }, (_, i) => {
        const t = i / 16;
        const swell = Math.max(0.04, Math.sin(Math.PI * t)) ** 0.45;
        const middle = (fairing.top + fairing.bottom) / 2;
        const half = (fairing.top - fairing.bottom) / 2;
        return Array.from({ length: 21 }, (_, k) => {
            const angle = (k / 20) * Math.PI * 2;
            const sine = Math.sin(angle);
            const cosine = Math.cos(angle);
            return new Vector3(
                fairing.halfWidth * swell * Math.sign(sine) * Math.abs(sine) ** 0.7,
                middle + half * swell * Math.sign(cosine) * Math.abs(cosine) ** 0.7,
                fairing.from + (fairing.to - fairing.from) * t
            );
        });
    });
    rig.add(loft(rings), materials.white);
}
