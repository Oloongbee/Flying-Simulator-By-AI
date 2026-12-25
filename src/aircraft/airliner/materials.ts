// Materials shared by one airliner.
import {
    DoubleSide,
    MeshBasicMaterial,
    MeshPhysicalMaterial,
    MeshStandardMaterial,
    type CanvasTexture,
} from "three";
import { skinTexture } from "../exterior/textures.ts";

const paint = { roughness: 0.34, metalness: 0.05, clearcoat: 0.5, clearcoatRoughness: 0.2 };

export function createMaterials(livery: CanvasTexture, fin: CanvasTexture) {
    return {
        livery: new MeshPhysicalMaterial({ ...paint, map: livery }),
        fin: new MeshPhysicalMaterial({ ...paint, map: fin }),
        wing: new MeshPhysicalMaterial({ ...paint, color: 0xc3c9ce, map: skinTexture(false) }),
        white: new MeshPhysicalMaterial({ ...paint, color: 0xe9ecee }),
        metal: new MeshStandardMaterial({ color: 0xb4bac0, roughness: 0.32, metalness: 0.85 }),
        /** Per-vertex colours: tyres, struts, dark ducts and window frames. */
        parts: new MeshStandardMaterial({ vertexColors: true, roughness: 0.65, metalness: 0.2 }),
        glass: new MeshStandardMaterial({
            color: 0x1d2c38,
            roughness: 0.06,
            metalness: 0.7,
            envMapIntensity: 1.6,
        }),
        blur: new MeshBasicMaterial({
            color: 0x55595f,
            transparent: true,
            opacity: 0,
            depthWrite: false,
            side: DoubleSide,
        }),
    };
}

export type Materials = ReturnType<typeof createMaterials>;
