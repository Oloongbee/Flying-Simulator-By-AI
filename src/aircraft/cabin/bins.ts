/** Overhead bins with the light strips on top and the reading lights and belt signs below. */
import { ExtrudeGeometry, PlaneGeometry, Shape, Vector2 } from "three";
import { type StaticBatch } from "../cockpit/geometry";
import { pieces, type Range } from "./lining";
import type { CabinMaterials } from "./materials";
import { box } from "./parts";
import type { DeckPlan } from "./plan";

const LENGTH = 1.1;
/** Half width of the bins over the middle seats. */
const CENTRE_HALF = 0.74;

/** Outline across the cabin: x from the centre line, y above the lower edge. */
function sideProfile(inner: number, outer: number): [number, number][] {
    return [
        [outer, 0],
        [inner + 0.16, 0.05],
        [inner + 0.04, 0.11],
        [inner, 0.22],
        [inner + 0.08, 0.44],
        [inner + 0.24, 0.53],
        [outer - 0.28, 0.53],
    ];
}

function centreProfile(): [number, number][] {
    const half: [number, number][] = [
        [CENTRE_HALF - 0.16, 0.03],
        [CENTRE_HALF - 0.04, 0.11],
        [CENTRE_HALF, 0.22],
        [CENTRE_HALF - 0.08, 0.44],
        [CENTRE_HALF - 0.24, 0.53],
    ];
    const other = half.map(([x, y]): [number, number] => [-x, y]).reverse();
    return [...half, ...other];
}

export function addBins(batch: StaticBatch, materials: CabinMaterials, plan: DeckPlan): void {
    const { inner, outer, sides, centre } = plan.bins;
    const base = plan.floor + plan.bins.base;
    const run = (outline: [number, number][], ranges: Range[], handles: number[]) => {
        const shape = new Shape(outline.map(([x, y]) => new Vector2(x, y)));
        for (const range of ranges) {
            const parts = pieces(range, LENGTH);
            const depth = parts[0][1] - parts[0][0] - 0.012;
            const geometry = new ExtrudeGeometry(shape, { depth, bevelEnabled: false });
            for (const [front, aft] of parts) {
                batch.add(geometry, materials.bin, [0, base, front]);
                for (const x of handles) {
                    const place: [number, number, number] = [x, base + 0.2, (front + aft) / 2];
                    batch.add(box(0.012, 0.03, 0.16, 0.005), materials.trim, place);
                }
            }
        }
    };
    const outline = sideProfile(inner, outer);
    run(
        outline.map(([x, y]) => [-x, y]),
        sides,
        [-inner - 0.005]
    );
    run(outline, sides, [inner + 0.005]);
    run(centreProfile(), centre, [-CENTRE_HALF - 0.005, CENTRE_HALF + 0.005]);

    const strip = ([front, aft]: Range, x: number) =>
        batch.add(box(0.05, 0.03, aft - front), materials.lamp, [
            x,
            base + 0.56,
            (front + aft) / 2,
        ]);
    for (const side of [-1, 1]) {
        for (const range of sides) strip(range, side * (inner + 0.17));
        for (const range of centre) strip(range, side * (CENTRE_HALF - 0.3));
    }

    const covered = (ranges: Range[], z: number) => ranges.some(([a, b]) => z > a && z < b);
    for (const { first, rows, pitch, columns } of plan.sections) {
        for (let row = 0; row < rows; row++) {
            const z = first + row * pitch - 0.2;
            for (const { x } of columns) {
                const side = Math.sign(x);
                if (!covered(side ? sides : centre, z)) continue;
                const lamps = side ? side * (inner + 0.44) : 0;
                const sign = side ? side * (inner + 0.29) : 0;
                batch.add(box(0.5, 0.012, 0.16, 0.005), materials.trim, [lamps, base + 0.027, z]);
                // The belt sign faces the passengers of the row behind it.
                batch.add(box(0.22, 0.06, 0.03, 0.006), materials.trim, [sign, base, z + 0.09]);
                const face = new PlaneGeometry(0.2, 0.05);
                batch.add(face, materials.belts, [sign, base, z + 0.1055]);
            }
        }
    }
}
