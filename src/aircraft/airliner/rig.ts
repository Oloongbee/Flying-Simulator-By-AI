// Moving parts as rigid bones: all geometry of one material becomes a single skinned mesh.
import {
    Bone,
    BufferAttribute,
    Color,
    Group,
    Matrix4,
    Skeleton,
    SkinnedMesh,
    Vector3,
    type BufferGeometry,
    type Material,
} from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";

export type Layer = "body" | "nose";

interface Batch {
    material: Material;
    layer: Layer;
    parts: BufferGeometry[];
}

export class Rig {
    private readonly root = new Bone();
    private readonly bones: Bone[] = [this.root];
    private readonly homes: Vector3[] = [new Vector3()];
    private readonly batches: Batch[] = [];

    /** A bone pivoting at `position` (body frame); returns it for animation. */
    bone(position: Vector3, parent: Bone = this.root): Bone {
        const bone = new Bone();
        bone.position.copy(position).sub(this.homes[this.bones.indexOf(parent)]);
        parent.add(bone);
        this.bones.push(bone);
        this.homes.push(position.clone());
        return bone;
    }

    /** Geometry is given in the body frame. A colour is stored per vertex when passed. */
    add(
        geometry: BufferGeometry,
        material: Material,
        bone: Bone = this.root,
        options: { layer?: Layer; colour?: number } = {}
    ): void {
        const part = geometry.index ? geometry.toNonIndexed() : geometry;
        const count = part.getAttribute("position").count;
        const index = this.bones.indexOf(bone);
        const skinIndex = new Uint16Array(count * 4);
        const skinWeight = new Float32Array(count * 4);
        for (let i = 0; i < count; i++) {
            skinIndex[i * 4] = index;
            skinWeight[i * 4] = 1;
        }
        part.setAttribute("skinIndex", new BufferAttribute(skinIndex, 4));
        part.setAttribute("skinWeight", new BufferAttribute(skinWeight, 4));
        if (options.colour !== undefined) {
            const colour = new Color(options.colour);
            const colours = new Float32Array(count * 3);
            for (let i = 0; i < count; i++) colour.toArray(colours, i * 3);
            part.setAttribute("color", new BufferAttribute(colours, 3));
        }
        const layer = options.layer ?? "body";
        let batch = this.batches.find((b) => b.material === material && b.layer === layer);
        if (!batch) this.batches.push((batch = { material, layer, parts: [] }));
        batch.parts.push(part);
    }

    build(): { group: Group; nose: Group } {
        const group = new Group();
        const nose = new Group();
        group.add(nose, this.root);
        group.updateMatrixWorld(true);
        const skeleton = new Skeleton(this.bones);
        for (const { material, layer, parts } of this.batches) {
            const mesh = new SkinnedMesh(mergeGeometries(parts), material);
            mesh.bind(skeleton, new Matrix4());
            mesh.frustumCulled = false;
            mesh.castShadow = !material.transparent;
            mesh.receiveShadow = !material.transparent;
            (layer === "nose" ? nose : group).add(mesh);
        }
        return { group, nose };
    }
}
