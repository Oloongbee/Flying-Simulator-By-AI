import {
    AdditiveBlending,
    DoubleSide,
    MeshBasicMaterial,
    MeshStandardMaterial,
    Vector2,
} from "three";
import { colorTexture, createCanvas, surfaceMaps, SurfaceMaps } from "./textures";

function surfaced(
    color: number,
    roughness: number,
    metalness: number,
    maps: SurfaceMaps,
    strength: number
): MeshStandardMaterial {
    const material = new MeshStandardMaterial({
        color,
        roughness,
        metalness,
        normalMap: maps.normalMap,
        roughnessMap: maps.roughnessMap,
        normalScale: new Vector2(strength, strength),
    });
    // Batched geometry using this material gets box-projected UVs in metres.
    material.userData.worldUv = 0.09;
    return material;
}

function glassMaterial(): MeshBasicMaterial {
    const [canvas, context] = createCanvas(256, 256);
    context.fillStyle = "#000";
    context.fillRect(0, 0, 256, 256);
    const streak = context.createLinearGradient(0, 0, 256, 256);
    streak.addColorStop(0.12, "rgba(190,215,240,0)");
    streak.addColorStop(0.27, "rgba(190,215,240,0.55)");
    streak.addColorStop(0.42, "rgba(190,215,240,0)");
    streak.addColorStop(0.75, "rgba(190,215,240,0.12)");
    streak.addColorStop(0.85, "rgba(190,215,240,0)");
    context.fillStyle = streak;
    context.fillRect(0, 0, 256, 256);
    return new MeshBasicMaterial({
        map: colorTexture(canvas),
        transparent: true,
        opacity: 0.12,
        depthWrite: false,
        blending: AdditiveBlending,
    });
}

export function createMaterials() {
    const grain = surfaceMaps(48, 3, 2.2, 7);
    const leather = surfaceMaps(32, 3, 2, 31);
    const fabric = surfaceMaps(64, 2, 2.5, 57);
    const plain = (color: number, roughness: number, metalness = 0) =>
        new MeshStandardMaterial({ color, roughness, metalness });
    return {
        grain,
        paint: surfaced(0x55595d, 0.6, 0.25, grain, 0.35),
        glareshield: new MeshStandardMaterial({
            color: 0x0d0e0f,
            roughness: 1,
            normalMap: leather.normalMap,
            normalScale: new Vector2(0.12, 0.12),
            envMapIntensity: 0,
            userData: { worldUv: 0.09 },
        }),
        vinyl: surfaced(0x9a9284, 0.75, 0, leather, 0.5),
        vinylDark: surfaced(0x4a4742, 0.7, 0, leather, 0.6),
        leather: surfaced(0x37322d, 0.6, 0, leather, 0.8),
        carpet: surfaced(0x33312e, 1, 0, fabric, 1),
        headliner: surfaced(0xbdb6a6, 0.95, 0, fabric, 0.6),
        plastic: surfaced(0x17181a, 0.45, 0, grain, 0.2),
        bezel: plain(0x0d0e10, 0.35, 0.3),
        metal: plain(0xa9adb0, 0.35, 0.85),
        darkMetal: plain(0x4b4d50, 0.45, 0.8),
        red: plain(0xa4140f, 0.4),
        white: plain(0xe9e6dc, 0.5),
        stitch: plain(0x8d877a, 0.9),
        /** Needles and card markings that get a soft glow at night. */
        needle: new MeshStandardMaterial({
            color: 0xf4f2ea,
            roughness: 0.5,
            emissive: 0xffc890,
            emissiveIntensity: 0,
            side: DoubleSide,
        }),
        needleOrange: new MeshStandardMaterial({
            color: 0xff9a1e,
            roughness: 0.5,
            emissive: 0xff7a10,
            emissiveIntensity: 0.15,
            side: DoubleSide,
        }),
        glass: glassMaterial(),
    };
}

export type Materials = ReturnType<typeof createMaterials>;
