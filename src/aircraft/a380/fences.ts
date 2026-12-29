// Lower halves of the arrowhead wingtip fences.
import { Vector3 } from "three";
import { loft } from "../exterior/geometry.ts";
import type { Materials } from "../airliner/materials.ts";
import type { Rig } from "../airliner/rig.ts";

/** x, y, leading edge z, chord from the wing tip downwards. */
const SECTIONS = [
    [39.3, 1.55, 15.2, 3.9],
    [39.55, 1.0, 16.6, 2.5],
    [39.75, 0.35, 17.9, 0.9],
];

export function buildFences(rig: Rig, materials: Materials): void {
    for (const side of [-1, 1]) {
        const rings = SECTIONS.map(([x, y, z, chord]) =>
            Array.from({ length: 13 }, (_, k) => {
                const angle = (k / 12) * Math.PI * 2;
                const t = (1 - Math.cos(angle)) / 2;
                const half = Math.sin(angle) * (1 - 0.45 * t) * chord * 0.05;
                return new Vector3(side * (x + half), y, z + t * chord);
            })
        );
        rig.add(loft(rings), materials.white);
    }
}
