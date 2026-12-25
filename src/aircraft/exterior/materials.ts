// The few materials shared by the whole airframe.
import {
    BackSide,
    DoubleSide,
    MeshBasicMaterial,
    MeshPhysicalMaterial,
    MeshStandardMaterial,
} from "three";
import { finTexture, liveryTexture, NAVY, propellerDiscTexture, skinTexture } from "./textures.ts";

const paint = { roughness: 0.34, metalness: 0.05, clearcoat: 0.5, clearcoatRoughness: 0.2 };

export function createMaterials() {
    return {
        livery: new MeshPhysicalMaterial({
            ...paint,
            map: liveryTexture(false),
            bumpMap: liveryTexture(true),
            bumpScale: 0.6,
        }),
        skin: new MeshPhysicalMaterial({
            ...paint,
            map: skinTexture(false),
            bumpMap: skinTexture(true),
            bumpScale: 0.6,
        }),
        fin: new MeshPhysicalMaterial({ ...paint, map: finTexture() }),
        navy: new MeshPhysicalMaterial({ ...paint, color: NAVY }),
        lining: new MeshStandardMaterial({ color: 0xbdb6a6, roughness: 0.95, side: BackSide }),
        bulkhead: new MeshStandardMaterial({ color: 0xaaa394, roughness: 0.95, side: DoubleSide }),
        glass: new MeshPhysicalMaterial({
            color: 0x27414f,
            roughness: 0.04,
            metalness: 0.2,
            transparent: true,
            opacity: 0.32,
            depthWrite: false,
            envMapIntensity: 1.6,
        }),
        dark: new MeshStandardMaterial({ color: 0x17181a, roughness: 0.75 }),
        metal: new MeshStandardMaterial({ color: 0x9aa0a6, roughness: 0.35, metalness: 0.85 }),
        blade: new MeshStandardMaterial({
            color: 0x2b2d31,
            roughness: 0.45,
            metalness: 0.5,
            transparent: true,
        }),
        bladeTip: new MeshStandardMaterial({
            color: 0xe0b83e,
            roughness: 0.5,
            transparent: true,
        }),
        disc: new MeshBasicMaterial({
            map: propellerDiscTexture(),
            transparent: true,
            depthWrite: false,
            side: DoubleSide,
        }),
        upholstery: new MeshStandardMaterial({ color: 0x4a4c55, roughness: 0.9 }),
    };
}

export type Materials = ReturnType<typeof createMaterials>;
