/** A320 side consoles with the side sticks, tillers and document stowage. */
import { box, cylinder } from "../cockpit/geometry";
import type { Deck } from "../flightdeck/deck";
import { createTillers } from "../flightdeck/pedals";

const TOP = -0.6;

export function createSideConsoles(deck: Deck, floor: number): void {
    const { batch, materials } = deck;
    const sticks = [-1, 1].map((side) => {
        const x = side * 1.07;
        batch.add(box(0.3, TOP - floor, 1.05, 0.02), materials.panel, [
            side * 1.09,
            (TOP + floor) / 2,
            0.02,
        ]);
        batch.add(box(0.24, 0.012, 0.3, 0.004), materials.plastic, [side * 1.09, TOP, 0.28]);
        // Armrest behind the stick and sliding window crank beside it.
        batch.add(box(0.11, 0.05, 0.26, 0.022), materials.seat, [side * 0.98, TOP + 0.05, 0.02]);
        batch.add(cylinder(0.06, 0.072, 0.035, 20), materials.plastic, [x, TOP + 0.015, -0.24]);
        return deck.moving([x, TOP + 0.02, -0.24], (parts) => {
            parts.add(cylinder(0.014, 0.024, 0.07, 14), materials.darkMetal, [0, 0.035, 0]);
            parts.add(
                box(0.042, 0.11, 0.05, 0.018),
                materials.plastic,
                [0, 0.12, -0.006],
                [-0.16, 0, 0]
            );
            parts.add(box(0.05, 0.022, 0.058, 0.01), materials.plastic, [0, 0.178, -0.016]);
            parts.add(cylinder(0.009, 0.009, 0.012, 10), materials.red, [
                -side * 0.012,
                0.193,
                -0.012,
            ]);
        });
    });
    deck.updaters.push(({ controls }) => {
        for (const stick of sticks) {
            stick.rotation.x = controls.elevator * 0.3;
            stick.rotation.z = -controls.aileron * 0.3;
        }
    });
    createTillers(deck, [
        [-1.02, TOP + 0.015, -0.44],
        [1.02, TOP + 0.015, -0.44],
    ]);
}
