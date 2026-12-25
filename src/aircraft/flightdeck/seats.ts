/** The two pilot seats with column, rails, armrests and harness. */
import { box, cylinder } from "../cockpit/geometry";
import type { Deck } from "./deck";

export function createSeats(deck: Deck, floor: number, eyeOffset: number): void {
    const { batch, materials } = deck;
    for (const side of [-1, 1]) {
        const x = side * eyeOffset;
        const cushion = -0.74;
        batch.add(box(0.46, 0.11, 0.46, 0.045), materials.seat, [x, cushion, 0.08]);
        for (const edge of [-1, 1]) {
            batch.add(box(0.08, 0.14, 0.44, 0.035), materials.seat, [
                x + edge * 0.2,
                cushion + 0.01,
                0.08,
            ]);
            batch.add(
                box(0.07, 0.6, 0.11, 0.03),
                materials.seat,
                [x + edge * 0.2, -0.44, 0.34],
                [0.14, 0, 0]
            );
            batch.add(box(0.06, 0.05, 0.3, 0.022), materials.plastic, [
                x + edge * 0.28,
                -0.53,
                0.17,
            ]);
            batch.add(
                box(0.045, 0.56, 0.012),
                materials.darkMetal,
                [x + edge * 0.09, -0.41, 0.292],
                [0.14, 0, 0]
            );
            batch.add(box(0.035, 0.03, 0.62), materials.metal, [
                x + edge * 0.15,
                floor + 0.02,
                0.14,
            ]);
        }
        batch.add(box(0.36, 0.68, 0.09, 0.035), materials.seat, [x, -0.42, 0.34], [0.14, 0, 0]);
        batch.add(box(0.24, 0.17, 0.09, 0.04), materials.seat, [x, 0.02, 0.41]);
        batch.add(box(0.4, 0.1, 0.4, 0.02), materials.plastic, [x, cushion - 0.1, 0.1]);
        batch.add(cylinder(0.09, 0.12, -cushion + floor + 0.2, 12), materials.darkMetal, [
            x,
            (cushion - 0.14 + floor) / 2,
            0.12,
        ]);
    }
}
