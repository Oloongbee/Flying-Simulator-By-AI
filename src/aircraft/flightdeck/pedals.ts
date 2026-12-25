/** Rudder pedals of both seats and the nose wheel tillers. */
import { box, cylinder, Triple, tube } from "../cockpit/geometry";
import type { Deck } from "./deck";

export function createPedals(deck: Deck, floor: number, eyeOffset: number): void {
    const { materials } = deck;
    const feet = [-1, 1].map((foot) =>
        deck.moving([0, floor + 0.16, -0.86], (batch) => {
            for (const seat of [-1, 1]) {
                const x = seat * eyeOffset + foot * 0.13;
                batch.add(
                    box(0.1, 0.15, 0.025, 0.008),
                    materials.darkMetal,
                    [x, 0, 0],
                    [-0.35, 0, 0]
                );
                batch.add(box(0.03, 0.03, 0.3), materials.metal, [x, -0.06, -0.15]);
            }
        })
    );
    deck.updaters.push(({ controls }) => {
        feet[0].position.z = -0.86 + controls.rudder * 0.07;
        feet[1].position.z = -0.86 - controls.rudder * 0.07;
    });
}

export function createTillers(deck: Deck, positions: Triple[]): void {
    const { materials, batch } = deck;
    const wheels = positions.map((position) => {
        batch.add(cylinder(0.045, 0.055, 0.03, 16), materials.plastic, position);
        return deck.moving([position[0], position[1] + 0.03, position[2]], (parts) => {
            parts.add(
                tube(
                    [
                        [-0.05, 0.02, 0.01],
                        [-0.035, 0.022, -0.035],
                        [0.035, 0.022, -0.035],
                        [0.05, 0.02, 0.01],
                    ],
                    0.01,
                    14
                ),
                materials.darkMetal
            );
            parts.add(box(0.1, 0.012, 0.018, 0.005), materials.darkMetal, [0, 0.018, 0.008]);
        });
    });
    deck.updaters.push(({ controls }) => {
        for (const wheel of wheels) wheel.rotation.y = -controls.rudder * 0.9;
    });
}
