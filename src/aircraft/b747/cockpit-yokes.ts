/** The two control columns with their large two-horned wheels. */
import { box, cylinder, knob, tube } from "../cockpit/geometry";
import type { Deck } from "../flightdeck/deck";

/** Wheel hub relative to the column pivot: height and station. */
const HUB_HEIGHT = 0.64;
const HUB_STATION = 0.17;

export function createYokes(deck: Deck, floor: number, eyeOffset: number): void {
    const { materials, batch } = deck;
    const station = -0.62;
    for (const side of [-1, 1]) {
        batch.add(box(0.16, 0.09, 0.2, 0.03), materials.plastic, [
            side * eyeOffset,
            floor + 0.04,
            station,
        ]);
    }
    const columns = deck.moving([0, floor, station], (parts) => {
        for (const side of [-1, 1]) {
            const x = side * eyeOffset;
            parts.add(
                tube(
                    [
                        [x, 0, 0],
                        [x, 0.3, -0.02],
                        [x, 0.53, 0.03],
                        [x, HUB_HEIGHT, HUB_STATION - 0.05],
                    ],
                    0.032,
                    16
                ),
                materials.darkMetal
            );
        }
    });
    const wheels = [-1, 1].map((side) =>
        deck.moving(
            [side * eyeOffset, HUB_HEIGHT, HUB_STATION],
            (parts) => {
                parts.add(knob(0.035, 0.08), materials.darkMetal, [0, 0, -0.03]);
                parts.add(box(0.11, 0.07, 0.035, 0.015), materials.plastic, [0, 0, 0.012]);
                // Chart clip and checklist card on the hub.
                parts.add(box(0.085, 0.045, 0.006, 0.002), materials.white, [0, 0.005, 0.033]);
                for (const horn of [-1, 1]) {
                    parts.add(
                        tube(
                            [
                                [horn * 0.04, -0.015, 0.01],
                                [horn * 0.13, -0.03, 0.012],
                                [horn * 0.18, 0.01, 0.015],
                                [horn * 0.185, 0.08, 0.012],
                                [horn * 0.15, 0.12, 0],
                            ],
                            0.018,
                            24
                        ),
                        materials.plastic
                    );
                    parts.add(cylinder(0.022, 0.022, 0.075, 12), materials.plastic, [
                        horn * 0.183,
                        0.045,
                        0.014,
                    ]);
                    parts.add(box(0.018, 0.022, 0.014, 0.004), materials.darkMetal, [
                        horn * 0.155,
                        0.125,
                        0.008,
                    ]);
                }
                parts.add(cylinder(0.007, 0.007, 0.01, 8), materials.red, [
                    -side * 0.15,
                    0.14,
                    0.008,
                ]);
            },
            columns
        )
    );
    deck.updaters.push(({ controls }) => {
        columns.rotation.x = controls.elevator * 0.17;
        for (const wheel of wheels) wheel.rotation.z = -controls.aileron * 1.2;
    });
}
