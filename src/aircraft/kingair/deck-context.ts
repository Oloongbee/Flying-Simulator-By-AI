// Shared state and helpers of the King Air flight deck builders.
import {
    BufferAttribute,
    BufferGeometry,
    Group,
    Mesh,
    MeshBasicMaterial,
    MeshStandardMaterial,
    PlaneGeometry,
} from "three";
import type { CockpitControl, CockpitUpdate } from "../../core/types.ts";
import { box, StaticBatch, type Triple } from "../cockpit/geometry.ts";
import type { Materials } from "../cockpit/materials.ts";
import { colorTexture, createCanvas } from "../cockpit/textures.ts";

export type Updater = (update: CockpitUpdate) => void;

export interface Deck {
    group: Group;
    batch: StaticBatch;
    materials: Materials;
    controls: CockpitControl[];
    updaters: Updater[];
    /** Printed markings that glow softly at night. */
    backlit: MeshStandardMaterial[];
    /** Latest values, used to turn relative drags into absolute actions. */
    latest: CockpitUpdate | null;
}

export const PANEL_Z = -4.0;

const HIT_MATERIAL = new MeshBasicMaterial();

/** Invisible meshes are still found by the raycaster and cost no draw call. */
export function hitZone(deck: Deck, size: Triple, position: Triple): Mesh {
    const zone = new Mesh(box(...size), HIT_MATERIAL);
    zone.position.set(...position);
    zone.visible = false;
    deck.group.add(zone);
    return zone;
}

/** A moving part, merged into as few meshes as it has materials. */
export function assembly(deck: Deck, position: Triple, build: (batch: StaticBatch) => void) {
    const group = new Group();
    group.position.set(...position);
    const batch = new StaticBatch();
    build(batch);
    batch.build(group);
    deck.group.add(group);
    return group;
}

/** Four corners in order; used with double sided shell materials. */
export function quad(a: Triple, b: Triple, c: Triple, d: Triple): BufferGeometry {
    const geometry = new BufferGeometry();
    const positions = new Float32Array([...a, ...b, ...c, ...a, ...c, ...d]);
    const uvs = new Float32Array([0, 0, 1, 0, 1, 1, 0, 0, 1, 1, 0, 1]);
    geometry.setAttribute("position", new BufferAttribute(positions, 3));
    geometry.setAttribute("uv", new BufferAttribute(uvs, 2));
    geometry.computeVertexNormals();
    return geometry;
}

/** `text` and `line` take metres from the centre of the plate, y up. */
export interface Stencil {
    context: CanvasRenderingContext2D;
    text(x: number, y: number, value: string, size?: number, colour?: string): void;
    frame(x: number, y: number, width: number, height: number): void;
}

const PIXELS_PER_METRE = 1500;

/** A thin printed plate: background and markings come from one canvas, so one draw call. */
export function plate(
    deck: Deck,
    width: number,
    height: number,
    background: string,
    draw: (stencil: Stencil) => void
): Mesh {
    const [canvas, context] = createCanvas(
        Math.round(width * PIXELS_PER_METRE),
        Math.round(height * PIXELS_PER_METRE)
    );
    const atX = (x: number) => (x + width / 2) * PIXELS_PER_METRE;
    const atY = (y: number) => (height / 2 - y) * PIXELS_PER_METRE;
    context.fillStyle = background;
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.textAlign = "center";
    context.textBaseline = "middle";
    draw({
        context,
        text(x, y, value, size = 0.009, colour = "#e6e4da") {
            context.fillStyle = colour;
            context.font = `bold ${size * PIXELS_PER_METRE}px Arial, sans-serif`;
            context.fillText(value, atX(x), atY(y));
        },
        frame(x, y, frameWidth, frameHeight) {
            context.strokeStyle = "#8d928f";
            context.lineWidth = 2;
            context.strokeRect(
                atX(x - frameWidth / 2),
                atY(y + frameHeight / 2),
                frameWidth * PIXELS_PER_METRE,
                frameHeight * PIXELS_PER_METRE
            );
        },
    });
    const map = colorTexture(canvas);
    const material = new MeshStandardMaterial({
        map,
        emissiveMap: map,
        emissive: 0xffc490,
        emissiveIntensity: 0,
        roughness: 0.75,
    });
    deck.backlit.push(material);
    const mesh = new Mesh(new PlaneGeometry(width, height), material);
    mesh.receiveShadow = true;
    deck.group.add(mesh);
    return mesh;
}
