/** Frees the GPU resources of a discarded model. Shared resources upload again when reused. */
import { Material, Mesh, Texture, type Object3D } from "three";

function disposeMaterial(material: Material): void {
    for (const value of Object.values(material)) {
        if (value instanceof Texture) value.dispose();
    }
    const uniforms = (material as { uniforms?: Record<string, { value: unknown }> }).uniforms;
    for (const uniform of Object.values(uniforms ?? {})) {
        if (uniform.value instanceof Texture) uniform.value.dispose();
    }
    material.dispose();
}

export function disposeModel(root: Object3D): void {
    root.traverse((node) => {
        const mesh = node as Partial<Mesh>;
        mesh.geometry?.dispose();
        const material = mesh.material;
        if (Array.isArray(material)) material.forEach(disposeMaterial);
        else if (material) disposeMaterial(material);
        (node as { dispose?: () => void }).dispose?.();
    });
    root.removeFromParent();
}
