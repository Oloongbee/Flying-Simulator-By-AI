/** Cabin materials, all lit by the cabin light. */
import {
    CanvasTexture,
    DoubleSide,
    MeshBasicMaterial,
    MeshStandardMaterial,
    SRGBColorSpace,
} from "three";
import type { DeckMaterials } from "../flightdeck/materials";
import type { CabinLight } from "./light";
import type { CabinColours } from "./plan";

export function createCabinMaterials(
    base: DeckMaterials,
    colours: CabinColours,
    light: CabinLight
) {
    const tint = (source: MeshStandardMaterial, color: number, grain = 0.45) => {
        const material = source.clone();
        material.userData = { ...source.userData };
        material.color.set(color);
        // The strips graze the walls, which would make the full grain look like plaster.
        material.normalScale.multiplyScalar(grain);
        light.apply(material);
        return material;
    };
    const plain = (color: number, roughness: number) =>
        tint(new MeshStandardMaterial({ roughness }), color);
    // Plain: any repeated grain shows as a grid under the light strips.
    const ceiling = plain(0xeceeec, 0.92);
    // Thin, so it must cast its shadow whichever side the sun is on. Batches let only materials
    // with a texture scale cast shadows.
    ceiling.side = DoubleSide;
    ceiling.userData.worldUv = 1;
    return {
        wall: tint(base.wall, 0xd9dcdc, 0.2),
        bin: tint(base.wall, 0xe6e8e7, 0.2),
        ceiling,
        unit: tint(base.wall, 0xb9c2c6),
        carpet: tint(base.carpet, colours.carpet),
        vinyl: tint(base.carpet, 0x5c6266),
        seat: tint(base.carpet, colours.seat, 0.15),
        headrest: plain(colours.headrest, 0.9),
        frame: plain(0xf0f1ef, 0.5),
        trim: plain(0x8a9499, 0.5),
        dark: plain(0x23292d, 0.6),
        steel: plain(0xa3abb0, 0.4),
        /** Takes the colour of each instance. */
        people: plain(0xffffff, 0.85),
        lamp: new MeshBasicMaterial({ color: 0xfff4e2 }),
        belts: signMaterial("系好安全带", "#ffb640", "#15191c"),
        exit: signMaterial("出口 EXIT", "#ffffff", "#0f7a45"),
        lavatory: signMaterial("洗手间", "#ffffff", "#2c5a78"),
    };
}

export type CabinMaterials = ReturnType<typeof createCabinMaterials>;

function signMaterial(text: string, color: string, background: string): MeshBasicMaterial {
    const canvas = document.createElement("canvas");
    canvas.width = 256;
    canvas.height = 64;
    const context = canvas.getContext("2d")!;
    context.fillStyle = background;
    context.fillRect(0, 0, 256, 64);
    context.fillStyle = color;
    context.font = "600 40px 'PingFang SC', 'Microsoft YaHei', sans-serif";
    context.textAlign = "center";
    context.textBaseline = "middle";
    context.fillText(text, 128, 34, 240);
    const map = new CanvasTexture(canvas);
    map.colorSpace = SRGBColorSpace;
    map.anisotropy = 8;
    return new MeshBasicMaterial({ map });
}
