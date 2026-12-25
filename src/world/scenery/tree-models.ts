/** Unit-sized tree shapes (height 1, crown radius 1) in two levels of detail. */
import {
    BufferGeometry,
    Color,
    ConeGeometry,
    CylinderGeometry,
    Float32BufferAttribute,
    IcosahedronGeometry,
    type Vector3,
    Vector3 as Vector,
} from "three";
import { hash } from "./random";

/** 0 conifer, 1 round broadleaf, 2 tall broadleaf. */
export type TreeKind = 0 | 1 | 2;

interface Part {
    geometry: BufferGeometry;
    low: number;
    high: number;
    /** Normals point away from here, which shades a crown as one soft volume. */
    center: Vector3;
}

function merge(parts: Part[]): BufferGeometry {
    const positions: number[] = [];
    const normals: number[] = [];
    const colors: number[] = [];
    const point = new Vector();
    const normal = new Vector();
    const color = new Color();
    for (const part of parts) {
        const geometry = part.geometry.index ? part.geometry.toNonIndexed() : part.geometry;
        const position = geometry.getAttribute("position");
        geometry.computeBoundingBox();
        const { min, max } = geometry.boundingBox!;
        for (let index = 0; index < position.count; index++) {
            point.fromBufferAttribute(position, index);
            positions.push(point.x, point.y, point.z);
            normal.subVectors(point, part.center);
            normal.y += 0.15;
            normal.normalize();
            normals.push(normal.x, normal.y, normal.z);
            const up = (point.y - min.y) / (max.y - min.y || 1);
            color.setScalar(part.low + (part.high - part.low) * up);
            colors.push(color.r, color.g, color.b);
        }
    }
    const result = new BufferGeometry();
    result.setAttribute("position", new Float32BufferAttribute(positions, 3));
    result.setAttribute("normal", new Float32BufferAttribute(normals, 3));
    result.setAttribute("color", new Float32BufferAttribute(colors, 3));
    return result;
}

/** Moves shared corners by the same amount so the surface stays closed. */
function roughen(geometry: BufferGeometry, amount: number, seed: number): BufferGeometry {
    const position = geometry.getAttribute("position");
    for (let index = 0; index < position.count; index++) {
        const x = position.getX(index);
        const y = position.getY(index);
        const z = position.getZ(index);
        const key = hash(Math.round(x * 41), Math.round(z * 41), Math.round(y * 41) + seed);
        const factor = 1 + (key - 0.5) * amount;
        position.setXYZ(index, x * factor, y * factor, z * factor);
    }
    return geometry;
}

function trunk(height: number): Part {
    const geometry = new CylinderGeometry(0.08, 0.13, height, 5, 1, true);
    geometry.translate(0, height / 2, 0);
    return { geometry, low: 0.25, high: 0.3, center: new Vector(0, height / 2, 0) };
}

function cone(radius: number, height: number, base: number, sides: number): Part {
    const geometry = roughen(new ConeGeometry(radius, height, sides, 1, true), 0.22, sides);
    geometry.translate(0, base + height / 2, 0);
    return { geometry, low: 0.55, high: 1.15, center: new Vector(0, base, 0) };
}

function blob(source: BufferGeometry, radius: number, height: number, middle: number): Part {
    source.scale(radius, height, radius);
    source.translate(0, middle, 0);
    return { geometry: source, low: 0.55, high: 1.2, center: new Vector(0, middle - 0.1, 0) };
}

export function detailedTrees(): BufferGeometry[] {
    return [
        merge([
            trunk(0.25),
            cone(1, 0.55, 0.16, 9),
            cone(0.76, 0.46, 0.4, 8),
            cone(0.5, 0.36, 0.65, 7),
        ]),
        merge([trunk(0.4), blob(roughen(new IcosahedronGeometry(1, 1), 0.42, 5), 1, 0.36, 0.63)]),
        merge([
            trunk(0.3),
            blob(roughen(new IcosahedronGeometry(1, 1), 0.32, 9), 0.82, 0.44, 0.58),
        ]),
    ];
}

/** Distant conifer and broadleaf: a handful of triangles each. */
export function distantTrees(): BufferGeometry[] {
    return [
        merge([cone(0.95, 0.92, 0.08, 6)]),
        merge([blob(new IcosahedronGeometry(1.05, 0), 1, 0.48, 0.52)]),
    ];
}
