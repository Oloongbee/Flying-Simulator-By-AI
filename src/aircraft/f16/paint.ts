/** Materials of the F-16 airframe: two-tone grey as vertex colours, glass, tail number. */
import {
    CanvasTexture,
    DoubleSide,
    MeshPhysicalMaterial,
    MeshStandardMaterial,
    SRGBColorSpace,
} from "three";

export const GREY = 0x8d949c;
export const LIGHT = 0xa9afb6;
export const DARK_GREY = 0x6d737b;

function tailNumber(): CanvasTexture {
    const canvas = document.createElement("canvas");
    canvas.width = 256;
    canvas.height = 96;
    const context = canvas.getContext("2d")!;
    context.fillStyle = "#33373d";
    context.textAlign = "center";
    context.textBaseline = "middle";
    context.font = '700 30px "Helvetica Neue", Arial, sans-serif';
    context.fillText("QY AF", 128, 22);
    context.font = '700 54px "Helvetica Neue", Arial, sans-serif';
    context.fillText("26-016", 128, 66);
    const texture = new CanvasTexture(canvas);
    texture.colorSpace = SRGBColorSpace;
    texture.anisotropy = 8;
    return texture;
}

export function createMaterials() {
    return {
        paint: new MeshStandardMaterial({
            vertexColors: true,
            roughness: 0.52,
            metalness: 0.2,
        }),
        dark: new MeshStandardMaterial({ color: 0x16171a, roughness: 0.7, side: DoubleSide }),
        metal: new MeshStandardMaterial({
            color: 0x6f6a66,
            roughness: 0.38,
            metalness: 0.8,
            side: DoubleSide,
        }),
        suit: new MeshStandardMaterial({ color: 0x4d5a41, roughness: 0.9 }),
        helmet: new MeshStandardMaterial({ color: 0xc3c7cb, roughness: 0.3, metalness: 0.2 }),
        glass: new MeshPhysicalMaterial({
            color: 0x6b6450,
            roughness: 0.03,
            metalness: 0.35,
            transparent: true,
            opacity: 0.3,
            depthWrite: false,
            envMapIntensity: 1.8,
        }),
        number: new MeshStandardMaterial({
            map: tailNumber(),
            transparent: true,
            depthWrite: false,
            roughness: 0.6,
        }),
    };
}

export type Materials = ReturnType<typeof createMaterials>;
