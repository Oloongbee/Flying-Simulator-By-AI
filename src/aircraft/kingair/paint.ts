// Airframe materials of the King Air: fictional white, dark green and gold corporate livery.
import {
    BufferAttribute,
    BufferGeometry,
    CanvasTexture,
    Color,
    DoubleSide,
    MeshBasicMaterial,
    MeshPhysicalMaterial,
    MeshStandardMaterial,
    SRGBColorSpace,
} from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { propellerDiscTexture } from "../exterior/textures.ts";

export const WHITE = 0xeef0ee;
export const GREEN = 0x14402f;
export const GOLD = 0xc6a24e;
export const GREY = 0xb9bdbd;

/** Side-projection window of the fuselage texture. */
export const LIVERY = { zMin: -5.6, zMax: 8.3, yMin: -0.75, yMax: 0.95 };
const WIDTH = 2048;
const HALF = 256;

const hex = (colour: number) => `#${colour.toString(16).padStart(6, "0")}`;

function paintSide(context: CanvasRenderingContext2D, right: boolean): void {
    const scaleX = WIDTH / (LIVERY.zMax - LIVERY.zMin);
    const scaleY = HALF / (LIVERY.yMax - LIVERY.yMin);
    const atX = (z: number) => (right ? LIVERY.zMax - z : z - LIVERY.zMin) * scaleX;
    const atY = (y: number) => (LIVERY.yMax - y) * scaleY + (right ? HALF : 0);
    const line = (points: [number, number][], width: number, colour: number) => {
        context.strokeStyle = hex(colour);
        context.lineWidth = width * scaleY;
        context.beginPath();
        points.forEach(([z, y], i) => context[i ? "lineTo" : "moveTo"](atX(z), atY(y)));
        context.stroke();
    };
    context.fillStyle = hex(WHITE);
    context.fillRect(0, atY(LIVERY.yMax), WIDTH, HALF);
    context.fillStyle = hex(GREY);
    context.fillRect(0, atY(-0.5), WIDTH, atY(LIVERY.yMin) - atY(-0.5));
    const stripe = (lift: number): [number, number][] => [
        [-5.6, -0.14 + lift],
        [-3.4, -0.1 + lift],
        [2.6, -0.1 + lift],
        [4.6, 0.14 + lift],
        [6.4, 0.55 + lift],
        [8.3, 0.75 + lift],
    ];
    line(stripe(0), 0.13, GREEN);
    line(stripe(0.11), 0.035, GOLD);
    line(stripe(-0.125), 0.035, GOLD);

    const porthole = (z: number) => {
        context.beginPath();
        context.ellipse(atX(z), atY(0.3), 0.15 * scaleX, 0.165 * scaleY, 0, 0, Math.PI * 2);
        context.fillStyle = "#1a2a36";
        context.fill();
        context.lineWidth = 0.028 * scaleY;
        context.strokeStyle = "#8f979c";
        context.stroke();
    };
    for (let i = 0; i < (right ? 7 : 6); i++) porthole(-1.9 + i * 0.5);
    context.strokeStyle = "#59636a";
    context.lineWidth = 2;
    if (!right) {
        // Airstair door with its window and handle.
        const [left, width] = [atX(1.42), 0.84 * scaleX];
        context.beginPath();
        context.roundRect(left, atY(0.68), width, atY(-0.56) - atY(0.68), 14);
        context.stroke();
        porthole(1.84);
        context.fillStyle = "#59636a";
        context.fillRect(atX(2.05), atY(0.02), 0.14 * scaleX, 0.04 * scaleY);
    } else {
        context.strokeRect(atX(0.35), atY(0.55), -0.6 * scaleX, 0.55 * scaleY);
    }
    context.strokeRect(atX(right ? -4.1 : -5.0), atY(0.02), 0.85 * scaleX, 0.3 * scaleY);

    context.fillStyle = hex(GREEN);
    context.font = `bold italic ${Math.round(0.3 * scaleY)}px Arial, sans-serif`;
    context.textAlign = "center";
    context.textBaseline = "middle";
    context.fillText("B-350K", atX(3.5), atY(0.44));
}

function liveryTexture(): CanvasTexture {
    const canvas = document.createElement("canvas");
    canvas.width = WIDTH;
    canvas.height = HALF * 2;
    const context = canvas.getContext("2d")!;
    paintSide(context, false);
    paintSide(context, true);
    const texture = new CanvasTexture(canvas);
    texture.colorSpace = SRGBColorSpace;
    texture.anisotropy = 8;
    return texture;
}

export function createMaterials() {
    const gloss = { roughness: 0.34, metalness: 0.05, clearcoat: 0.5, clearcoatRoughness: 0.2 };
    return {
        livery: new MeshPhysicalMaterial({ ...gloss, map: liveryTexture() }),
        /** All other painted parts, coloured per vertex. */
        paint: new MeshPhysicalMaterial({ ...gloss, vertexColors: true }),
        glass: new MeshPhysicalMaterial({
            color: 0x15242e,
            roughness: 0.05,
            metalness: 0.4,
            envMapIntensity: 1.6,
        }),
        dark: new MeshStandardMaterial({ color: 0x17181a, roughness: 0.75 }),
        metal: new MeshStandardMaterial({ color: 0x9aa0a6, roughness: 0.3, metalness: 0.85 }),
    };
}

export type Materials = ReturnType<typeof createMaterials>;

/** Blade and blur disc materials, one set per engine because each fades with its own speed. */
export function createPropellerMaterials() {
    return {
        blade: new MeshStandardMaterial({
            vertexColors: true,
            roughness: 0.45,
            metalness: 0.4,
            transparent: true,
        }),
        disc: new MeshBasicMaterial({
            map: propellerDiscTexture(),
            transparent: true,
            depthWrite: false,
            side: DoubleSide,
        }),
    };
}

export function tint(geometry: BufferGeometry, colour: number): BufferGeometry {
    const result = geometry.index ? geometry.toNonIndexed() : geometry;
    const { r, g, b } = new Color(colour);
    const count = result.getAttribute("position").count;
    const colours = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) colours.set([r, g, b], i * 3);
    result.setAttribute("color", new BufferAttribute(colours, 3));
    return result;
}

export function merge(parts: BufferGeometry[]): BufferGeometry {
    return mergeGeometries(parts.map((part) => (part.index ? part.toNonIndexed() : part)));
}
