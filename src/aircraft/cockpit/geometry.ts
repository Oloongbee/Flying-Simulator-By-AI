import {
    BufferAttribute,
    BufferGeometry,
    CylinderGeometry,
    Euler,
    Group,
    Material,
    Matrix4,
    Mesh,
    Object3D,
    Quaternion,
    Shape,
    ShapeGeometry,
    TubeGeometry,
    Vector3,
    CatmullRomCurve3,
    BoxGeometry,
} from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";

export type Triple = [number, number, number];

export function box(width: number, height: number, depth: number, radius = 0): BufferGeometry {
    if (radius <= 0) return new BoxGeometry(width, height, depth);
    return new RoundedBoxGeometry(width, height, depth, 2, radius);
}

export function cylinder(
    radiusTop: number,
    radiusBottom: number,
    length: number,
    sides = 16
): BufferGeometry {
    return new CylinderGeometry(radiusTop, radiusBottom, length, sides);
}

/** Cylinder whose axis points at the pilot (+Z). */
export function knob(radius: number, length: number, sides = 20): BufferGeometry {
    return new CylinderGeometry(radius, radius, length, sides).rotateX(Math.PI / 2);
}

export function tube(points: Triple[], radius: number, segments = 32): BufferGeometry {
    const curve = new CatmullRomCurve3(points.map((point) => new Vector3(...point)));
    return new TubeGeometry(curve, segments, radius, 10, false);
}

export function flatShape(points: [number, number][]): BufferGeometry {
    const shape = new Shape();
    points.forEach(([x, y], index) => (index ? shape.lineTo(x, y) : shape.moveTo(x, y)));
    return new ShapeGeometry(shape);
}

export function mesh(geometry: BufferGeometry, material: Material, position?: Triple): Mesh {
    const result = new Mesh(geometry, material);
    if (position) result.position.set(...position);
    result.receiveShadow = true;
    return result;
}

function projectUv(geometry: BufferGeometry, tile: number): void {
    const positions = geometry.getAttribute("position");
    const normals = geometry.getAttribute("normal");
    const uv = new Float32Array(positions.count * 2);
    for (let i = 0; i < positions.count; i++) {
        const alongX = Math.abs(normals.getX(i));
        const alongY = Math.abs(normals.getY(i));
        const alongZ = Math.abs(normals.getZ(i));
        const sideways = alongX > alongY && alongX > alongZ;
        const flat = !sideways && alongY > alongZ;
        uv[i * 2] = (sideways ? positions.getZ(i) : positions.getX(i)) / tile;
        uv[i * 2 + 1] = (flat ? positions.getZ(i) : positions.getY(i)) / tile;
    }
    geometry.setAttribute("uv", new BufferAttribute(uv, 2));
}

/** Collects static parts and merges them into one mesh per material to save draw calls. */
export class StaticBatch {
    private readonly buckets = new Map<Material, BufferGeometry[]>();

    add(
        geometry: BufferGeometry,
        material: Material,
        position: Triple = [0, 0, 0],
        rotation?: Triple
    ): void {
        const baked = geometry.index ? geometry.toNonIndexed() : geometry.clone();
        const quaternion = new Quaternion();
        if (rotation) quaternion.setFromEuler(new Euler(...rotation));
        baked.applyMatrix4(
            new Matrix4().compose(new Vector3(...position), quaternion, new Vector3(1, 1, 1))
        );
        const bucket = this.buckets.get(material);
        if (bucket) bucket.push(baked);
        else this.buckets.set(material, [baked]);
    }

    build(parent: Group): void {
        for (const [material, geometries] of this.buckets) {
            const merged = mergeGeometries(geometries);
            const tile = material.userData.worldUv as number | undefined;
            if (tile) projectUv(merged, tile);
            const result: Object3D = mesh(merged, material);
            // Only the bulky surfaces cast shadows; small hardware would double its draw calls.
            result.castShadow = tile !== undefined;
            parent.add(result);
        }
        this.buckets.clear();
    }
}
