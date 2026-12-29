/** Doors, lavatories, galleys and partitions of one deck. */
import { PlaneGeometry, type Material } from "three";
import { type StaticBatch, type Triple } from "../cockpit/geometry";
import { panelQuad } from "../flightdeck/shell";
import { pieces, wallPatch, windowFrame, type Range } from "./lining";
import type { CabinMaterials } from "./materials";
import { box } from "./parts";
import type { DeckShape, Face, Unit } from "./plan";

/** Turn about the vertical that points +z at the side a cabinet faces. */
const TURN: Record<Face, number> = {
    aft: 0,
    right: Math.PI / 2,
    front: Math.PI,
    left: -Math.PI / 2,
};

function addDoors(batch: StaticBatch, materials: CabinMaterials, shape: DeckShape): void {
    const { floor, doors } = shape.plan;
    for (const z of doors) {
        for (const side of [-1, 1]) {
            const span: Range = [z - 0.42, z + 0.42];
            const levels = [0.02, 0.47, 0.97, 1.42, 1.77].map((level) => floor + level);
            for (let i = 0; i + 1 < levels.length; i++) {
                const range: Range = [levels[i], levels[i + 1]];
                batch.add(wallPatch(shape, side, span, range, 0.05), materials.bin);
                for (const edge of span) {
                    const strip: Range = [edge - 0.02, edge + 0.02];
                    batch.add(wallPatch(shape, side, strip, range, 0.055), materials.trim);
                }
            }
            const height = floor + 1.17;
            const taper = shape.wall(z - 0.3, height) - shape.wall(z + 0.3, height);
            const turn = Math.atan2(taper, 0.6) * side;
            // Fittings follow the flat panel between two levels of the curved door.
            const at = (above: number, inset: number, along = 0): Triple => {
                const y = floor + above;
                const upper = levels.findIndex((level) => level >= y);
                const [low, high] = [levels[upper - 1], levels[upper]];
                const part = (y - low) / (high - low);
                const [a, b] = [shape.wall(z + along, low), shape.wall(z + along, high)];
                return [side * (a + (b - a) * part - inset), y, z + along];
            };
            const slope = shape.wall(z, floor + 0.97) - shape.wall(z, floor + 1.42);
            const tilt: Triple = [0, turn, side * Math.atan2(slope, 0.45)];
            // Slide pack, operating handle and viewing window.
            const pack = box(0.16, 0.3, 0.7, 0.05);
            batch.add(pack, materials.bin, at(0.25, 0.13), [0, turn, 0]);
            batch.add(box(0.05, 0.06, 0.34, 0.02), materials.steel, at(1.02, 0.08, 0.05), tilt);
            batch.add(windowFrame(0.17, 0.2), materials.frame, at(1.21, 0.06), tilt);
            batch.add(box(0.012, 0.18, 0.15, 0.004), materials.dark, at(1.21, 0.06), tilt);
            const sign = new PlaneGeometry(0.34, 0.085).rotateY((-side * Math.PI) / 2 + turn);
            const over = side * (shape.wall(z, floor + 1.88) - 0.05);
            batch.add(sign, materials.exit, [over, floor + 1.835, z]);
        }
    }
}

type Fit = (size: Triple, material: Material, along: number, y: number, out: number) => void;

/** Trolleys below the worktop, ovens and boxes above. */
function addGalleyBay(fit: Fit, materials: CabinMaterials, along: number): void {
    fit([0.29, 0.92, 0.02], materials.steel, along, 0.5, 0.012);
    fit([0.2, 0.04, 0.03], materials.dark, along, 0.86, 0.03);
    fit([0.05, 0.05, 0.03], materials.headrest, along + 0.08, 0.76, 0.02);
    fit([0.31, 0.03, 0.08], materials.trim, along, 1.0, 0.03);
    fit([0.29, 0.34, 0.02], materials.dark, along, 1.28, 0.012);
    fit([0.18, 0.025, 0.03], materials.steel, along, 1.4, 0.03);
    fit([0.29, 0.3, 0.02], materials.steel, along, 1.64, 0.012);
    fit([0.1, 0.03, 0.03], materials.dark, along, 1.55, 0.03);
}

function addUnit(
    batch: StaticBatch,
    materials: CabinMaterials,
    shape: DeckShape,
    unit: Unit
): void {
    const { left, right, front, aft, face, kind } = unit;
    const { floor } = shape.plan;
    const top = shape.ceiling((front + aft) / 2);
    const [x, z] = [(left + right) / 2, (front + aft) / 2];
    const middle: Triple = [x, (top + floor) / 2, z];
    batch.add(box(right - left, top - floor, aft - front), materials.unit, middle);
    if (kind === "plain") return;

    const turn = TURN[face];
    const [sine, cosine] = [Math.sin(turn), Math.cos(turn)];
    const across = face === "left" || face === "right";
    const width = across ? aft - front : right - left;
    const depth = (across ? right - left : aft - front) / 2;
    const place = (along: number, y: number, out: number): Triple => [
        x + along * cosine + (depth + out) * sine,
        floor + y,
        z - along * sine + (depth + out) * cosine,
    ];
    const fit: Fit = (size, material, along, y, out) =>
        batch.add(box(...size, 0.005), material, place(along, y, out), [0, turn, 0]);
    if (kind === "galley") {
        const count = Math.floor((width - 0.1) / 0.34);
        for (let i = 0; i < count; i++) {
            addGalleyBay(fit, materials, (i - (count - 1) / 2) * 0.35);
        }
        return;
    }
    // Two doors side by side where the cabinet is wide enough for two lavatories.
    for (const along of width > 1.5 ? [-width / 4, width / 4] : [0]) {
        fit([0.62, 1.74, 0.012], materials.bin, along, 0.9, 0.006);
        fit([0.12, 0.05, 0.03], materials.steel, along + 0.22, 0.98, 0.008);
        const sign = new PlaneGeometry(0.24, 0.06).rotateY(turn);
        batch.add(sign, materials.lavatory, place(along, 1.6, 0.02));
    }
}

/** Panels from the aisle to the wall, following the curve of the skin. */
function addPartitions(batch: StaticBatch, materials: CabinMaterials, shape: DeckShape): void {
    const { floor, partitions } = shape.plan;
    for (const { z: station, inner } of partitions) {
        const top = Math.max(shape.ceiling(station - 0.1), shape.ceiling(station + 0.1));
        const levels = pieces([floor, top], 0.4);
        for (const side of [-1, 1]) {
            const near = side * inner;
            for (const z of [station - 0.02, station + 0.02]) {
                for (const [low, high] of levels) {
                    // High up on the upper deck the skin may already be inside the aisle edge.
                    const [a, b] = [low, high].map((y) => Math.max(inner, shape.wall(z, y)));
                    const quad = panelQuad(
                        [near, low, z],
                        [side * a, low, z],
                        [side * b, high, z],
                        [near, high, z]
                    );
                    batch.add(quad, materials.unit);
                }
            }
            const post = box(0.03, top - floor, 0.06, 0.012);
            batch.add(post, materials.trim, [near, (top + floor) / 2, station]);
            const width = shape.wall(station, floor + 0.6) - inner - 0.12;
            const middle = side * (inner + 0.06 + width / 2);
            const stripes: [number, number, Material][] = [
                [0.59, 0.05, materials.headrest],
                [0.67, 0.02, materials.trim],
            ];
            for (const [y, height, material] of stripes) {
                const stripe = box(width, height, 0.006);
                batch.add(stripe, material, [middle, floor + y, station - 0.024]);
            }
        }
    }
}

export function addMonuments(
    batch: StaticBatch,
    materials: CabinMaterials,
    shape: DeckShape
): void {
    addDoors(batch, materials, shape);
    for (const unit of shape.plan.units) addUnit(batch, materials, shape, unit);
    addPartitions(batch, materials, shape);
}
