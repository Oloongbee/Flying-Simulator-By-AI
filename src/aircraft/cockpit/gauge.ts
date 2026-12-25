import {
    CircleGeometry,
    Group,
    Mesh,
    MeshStandardMaterial,
    RingGeometry,
    Texture,
    TorusGeometry,
} from "three";
import { cylinder, flatShape, knob, mesh, StaticBatch } from "./geometry";
import type { Materials } from "./materials";
import { colorTexture, createCanvas } from "./textures";

export const FACE_Z = -0.795;
export const NEEDLE_Z = -0.7925;
export const FONT = "Arial, Helvetica, sans-serif";
const FACE_SIZE = 512;

export interface PanelContext {
    group: Group;
    batch: StaticBatch;
    materials: Materials;
    /** Materials whose emissive intensity follows the night factor. */
    backlit: MeshStandardMaterial[];
}

export function backlitMaterial(context: PanelContext, map: Texture): MeshStandardMaterial {
    const material = new MeshStandardMaterial({
        map,
        emissiveMap: map,
        emissive: 0xffc490,
        emissiveIntensity: 0,
        roughness: 0.85,
    });
    context.backlit.push(material);
    return material;
}

/** Painter for a 512 pixel dial face. Angles are degrees clockwise from twelve o'clock. */
export class Dial {
    readonly canvas: HTMLCanvasElement;
    readonly draw: CanvasRenderingContext2D;

    constructor(background: string | null = "#0b0c0e") {
        [this.canvas, this.draw] = createCanvas(FACE_SIZE, FACE_SIZE);
        this.draw.textAlign = "center";
        this.draw.textBaseline = "middle";
        if (background) {
            this.draw.fillStyle = background;
            this.draw.fillRect(0, 0, FACE_SIZE, FACE_SIZE);
        }
    }

    point(angle: number, radius: number): [number, number] {
        const radians = (angle * Math.PI) / 180;
        return [256 + Math.sin(radians) * radius, 256 - Math.cos(radians) * radius];
    }

    tick(angle: number, inner: number, outer: number, width = 5, color = "#f2f0e8"): void {
        this.draw.strokeStyle = color;
        this.draw.lineWidth = width;
        this.draw.beginPath();
        this.draw.moveTo(...this.point(angle, inner));
        this.draw.lineTo(...this.point(angle, outer));
        this.draw.stroke();
    }

    arc(from: number, to: number, radius: number, width: number, color: string): void {
        const toCanvas = Math.PI / 180;
        this.draw.strokeStyle = color;
        this.draw.lineWidth = width;
        this.draw.beginPath();
        this.draw.arc(256, 256, radius, (from - 90) * toCanvas, (to - 90) * toCanvas);
        this.draw.stroke();
    }

    text(value: string, x: number, y: number, size: number, color = "#f2f0e8"): void {
        this.draw.fillStyle = color;
        this.draw.font = `bold ${size}px ${FONT}`;
        this.draw.fillText(value, x, y);
    }

    number(value: string, angle: number, radius: number, size: number): void {
        const [x, y] = this.point(angle, radius);
        this.text(value, x, y, size);
    }
}

/** Unit disc carrying a dial face, placed slightly in front of the panel. */
export function faceMesh(
    context: PanelContext,
    dial: Dial,
    x: number,
    y: number,
    radius: number
): Mesh {
    const face = mesh(
        new CircleGeometry(radius, 48),
        backlitMaterial(context, colorTexture(dial.canvas)),
        [x, y, FACE_Z]
    );
    context.group.add(face);
    return face;
}

/** Bezel ring, mounting screws and cover glass. */
export function bezel(context: PanelContext, x: number, y: number, radius: number): void {
    const { batch, materials } = context;
    batch.add(new TorusGeometry(radius * 1.04, radius * 0.085, 10, 48), materials.bezel, [
        x,
        y,
        -0.7915,
    ]);
    batch.add(new RingGeometry(radius * 1.08, radius * 1.17, 48), materials.darkMetal, [
        x,
        y,
        -0.7988,
    ]);
    for (const [signX, signY] of [
        [-1, -1],
        [1, -1],
        [-1, 1],
        [1, 1],
    ]) {
        const screwX = x + signX * radius * 0.9;
        const screwY = y + signY * radius * 0.9;
        batch.add(knob(radius * 0.085, 0.004, 10), materials.metal, [screwX, screwY, -0.798]);
        batch.add(
            cylinder(0.0004, 0.0004, radius * 0.13, 4),
            materials.bezel,
            [screwX, screwY, -0.7958],
            [0, 0, signX * 0.7]
        );
    }
    batch.add(new CircleGeometry(radius, 40), materials.glass, [x, y, -0.787]);
}

/**
 * Pointer pivoting at the dial centre. `length`, `width` and `tail` are in metres.
 * Set the angle with `setAngle`.
 */
export function needle(
    context: PanelContext,
    x: number,
    y: number,
    length: number,
    width: number,
    options: { tail?: number; depth?: number; material?: MeshStandardMaterial } = {}
): Mesh {
    const tail = options.tail ?? length * 0.22;
    const geometry = flatShape([
        [-width / 2, -tail],
        [width / 2, -tail],
        [width / 2, length * 0.6],
        [width * 0.12, length],
        [-width * 0.12, length],
        [-width / 2, length * 0.6],
    ]);
    const pointer = mesh(geometry, options.material ?? context.materials.needle, [
        x,
        y,
        NEEDLE_Z + (options.depth ?? 0),
    ]);
    context.group.add(pointer);
    return pointer;
}

export function setAngle(pointer: Mesh, degrees: number): void {
    pointer.rotation.z = (-degrees * Math.PI) / 180;
}

export function hub(context: PanelContext, x: number, y: number, radius: number): void {
    context.batch.add(knob(radius, 0.004), context.materials.bezel, [x, y, -0.789]);
}

export function clamp(value: number, low: number, high: number): number {
    return Math.min(high, Math.max(low, value));
}

/** Exponential approach, frame rate independent. */
export function approach(current: number, target: number, delta: number, tau: number): number {
    return current + (target - current) * (1 - Math.exp(-delta / tau));
}
