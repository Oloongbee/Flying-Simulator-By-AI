// A movable surface pivoting about an arbitrary hinge line.
import { Group, Mesh, Vector3, type BufferGeometry, type Material } from "three";

export interface Hinge {
    group: Group;
    /** Positive angle moves the trailing edge down (horizontal) or right (axis +y). */
    setAngle(angle: number): void;
}

export function hinge(
    geometry: BufferGeometry,
    material: Material,
    start: Vector3,
    end: Vector3
): Hinge {
    const group = new Group();
    group.position.copy(start);
    geometry.translate(-start.x, -start.y, -start.z);
    const mesh = new Mesh(geometry, material);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    group.add(mesh);
    const axis = end.clone().sub(start).normalize();
    return { group, setAngle: (angle) => void group.quaternion.setFromAxisAngle(axis, angle) };
}
