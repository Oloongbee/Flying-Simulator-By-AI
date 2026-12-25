// Small procedural geometry helpers shared by the airframe parts (body frame, metres).
import {
    BufferAttribute,
    BufferGeometry,
    CylinderGeometry,
    Mesh,
    type Material,
    Quaternion,
    Vector3,
} from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";

export type UvFunction = (point: Vector3) => [number, number];

function toGeometry(positions: number[], uvs: number[], indices: number[]): BufferGeometry {
    const geometry = new BufferGeometry();
    geometry.setAttribute("position", new BufferAttribute(new Float32Array(positions), 3));
    geometry.setAttribute("uv", new BufferAttribute(new Float32Array(uvs), 2));
    geometry.setIndex(indices);
    geometry.computeVertexNormals();
    return geometry;
}

function signedVolume(geometry: BufferGeometry): number {
    const position = geometry.getAttribute("position");
    const index = geometry.getIndex()!;
    const first = new Vector3();
    const second = new Vector3();
    const third = new Vector3();
    let volume = 0;
    for (let i = 0; i < index.count; i += 3) {
        first.fromBufferAttribute(position, index.getX(i));
        second.fromBufferAttribute(position, index.getX(i + 1));
        third.fromBufferAttribute(position, index.getX(i + 2));
        volume += first.dot(second.cross(third));
    }
    return volume;
}

function flipWinding(geometry: BufferGeometry): void {
    const index = geometry.getIndex()!;
    for (let i = 0; i < index.count; i += 3) {
        const swap = index.getX(i + 1);
        index.setX(i + 1, index.getX(i + 2));
        index.setX(i + 2, swap);
    }
    geometry.computeVertexNormals();
}

/**
 * Closed, outward-facing solid through a series of equally sized point rings, with flat end caps.
 * The first and last point of a ring may coincide, which keeps a hard edge there.
 */
export function loft(rings: Vector3[][], uvOf: UvFunction = (p) => [p.x, p.z]): BufferGeometry {
    const positions: number[] = [];
    const uvs: number[] = [];
    const indices: number[] = [];
    const push = (point: Vector3): number => {
        positions.push(point.x, point.y, point.z);
        uvs.push(...uvOf(point));
        return positions.length / 3 - 1;
    };
    const size = rings[0].length;
    rings.forEach((ring) => ring.forEach(push));
    for (let station = 0; station < rings.length - 1; station++) {
        for (let i = 0; i < size - 1; i++) {
            const a = station * size + i;
            const b = a + size;
            indices.push(a, b, a + 1, a + 1, b, b + 1);
        }
    }
    for (const [ring, reverse] of [
        [rings[0], true],
        [rings[rings.length - 1], false],
    ] as const) {
        const centre = ring
            .reduce((sum, point) => sum.add(point), new Vector3())
            .divideScalar(ring.length);
        const centreIndex = push(centre);
        const start = positions.length / 3;
        ring.forEach(push);
        for (let i = 0; i < size - 1; i++) {
            if (reverse) indices.push(centreIndex, start + i, start + i + 1);
            else indices.push(centreIndex, start + i + 1, start + i);
        }
    }
    const geometry = toGeometry(positions, uvs, indices);
    if (signedVolume(geometry) < 0) flipWinding(geometry);
    return geometry;
}

export function indexedGeometry(
    positions: number[],
    normals: number[],
    uvs: number[],
    indices: number[]
): BufferGeometry {
    const geometry = new BufferGeometry();
    geometry.setAttribute("position", new BufferAttribute(new Float32Array(positions), 3));
    geometry.setAttribute("normal", new BufferAttribute(new Float32Array(normals), 3));
    geometry.setAttribute("uv", new BufferAttribute(new Float32Array(uvs), 2));
    geometry.setIndex(indices);
    return geometry;
}

/** Round rod between two points. */
export function rod(from: Vector3, to: Vector3, radius: number, sides = 8, endRadius = radius) {
    const direction = to.clone().sub(from);
    const geometry = new CylinderGeometry(endRadius, radius, direction.length(), sides, 1);
    geometry.applyQuaternion(
        new Quaternion().setFromUnitVectors(new Vector3(0, 1, 0), direction.normalize())
    );
    const middle = from.clone().add(to).multiplyScalar(0.5);
    return geometry.translate(middle.x, middle.y, middle.z);
}

/** Streamlined (teardrop section) bar between two points, chord along +z. */
export function fairedBar(from: Vector3, to: Vector3, chord: number, thickness: number) {
    const along = to.clone().sub(from).normalize();
    const aft = new Vector3(0, 0, 1).addScaledVector(along, -along.z).normalize();
    const side = new Vector3().crossVectors(along, aft).normalize();
    const ringAt = (centre: Vector3) =>
        Array.from({ length: 13 }, (_, i) => {
            const angle = (i / 12) * Math.PI * 2;
            const t = (1 - Math.cos(angle)) / 2;
            const half = Math.sin(angle) * (1 - 0.35 * t) * (thickness / 2);
            return centre
                .clone()
                .addScaledVector(aft, (t - 0.4) * chord)
                .addScaledVector(side, half);
        });
    return loft([ringAt(from), ringAt(to)]);
}

/** Merges geometries that all carry position, normal and uv into one static mesh. */
export function mergedMesh(parts: BufferGeometry[], material: Material): Mesh {
    const prepared = parts.map((part) => (part.index ? part.toNonIndexed() : part));
    const mesh = new Mesh(mergeGeometries(prepared), material);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    return mesh;
}
