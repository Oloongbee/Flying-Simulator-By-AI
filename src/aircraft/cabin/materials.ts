/** Cabin materials. Their own faint glow stands in for the ceiling lights. */
import {
    CanvasTexture,
    Color,
    MeshBasicMaterial,
    MeshStandardMaterial,
    SRGBColorSpace,
} from "three";
import type { DeckMaterials } from "../flightdeck/materials";
import type { CabinColours } from "./plan";

/** Colour of the ceiling lights. */
const LAMP = new Color(1, 0.9, 0.74);

export function createCabinMaterials(base: DeckMaterials, colours: CabinColours) {
    const lit: MeshStandardMaterial[] = [];
    const tint = (source: MeshStandardMaterial, color: number) => {
        const material = source.clone();
        material.userData = { ...source.userData };
        material.color.set(color);
        material.emissive.set(color).multiply(LAMP);
        lit.push(material);
        return material;
    };
    const plain = (color: number, roughness: number) =>
        tint(new MeshStandardMaterial({ roughness }), color);
    return {
        lit,
        wall: tint(base.wall, 0xd9dcdc),
        bin: tint(base.wall, 0xe6e8e7),
        ceiling: tint(base.wall, 0xeceeec),
        unit: tint(base.wall, 0xb9c2c6),
        carpet: tint(base.carpet, colours.carpet),
        vinyl: tint(base.carpet, 0x5c6266),
        seat: tint(base.carpet, colours.seat),
        headrest: plain(colours.headrest, 0.9),
        frame: plain(0xf0f1ef, 0.5),
        trim: plain(0x8a9499, 0.5),
        dark: plain(0x23292d, 0.6),
        steel: plain(0xa3abb0, 0.4),
        /** Takes the colour of each instance. */
        people: new MeshStandardMaterial({ roughness: 0.85, emissive: 0x5a4632 }),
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
