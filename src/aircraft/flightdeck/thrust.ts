/** Thrust levers with the reverser levers hinged in front of them. */
import { box, cylinder } from "../cockpit/geometry";
import { clamp, Deck } from "./deck";
import { lerpAngle } from "./levers";

export interface QuadrantSpec {
    pivot: [number, number, number];
    /** Lateral position of every lever. */
    offsets: number[];
    /** Levers that carry a reverser lever; all of them when omitted. */
    reverserOffsets?: number[];
    length: number;
    /** Lever angles at idle (aft, positive) and full thrust. */
    idle: number;
    full: number;
    /** Knob width per lever. */
    grip: number;
}

export function createThrustQuadrant(deck: Deck, spec: QuadrantSpec): void {
    const { materials } = deck;
    const { offsets, length, grip } = spec;
    const span = Math.max(...offsets) - Math.min(...offsets) + grip;
    const levers = deck.moving(spec.pivot, (batch) => {
        for (const x of offsets) {
            batch.add(box(0.012, length, 0.02), materials.metal, [x, length / 2, 0]);
            batch.add(box(grip, 0.036, 0.044, 0.014), materials.plastic, [x, length, 0.004]);
            batch.add(box(grip * 0.7, 0.006, 0.02, 0.002), materials.white, [
                x,
                length + 0.019,
                0.01,
            ]);
            batch.add(box(0.008, 0.012, 0.012, 0.003), materials.red, [
                x + (x < 0 ? -1 : 1) * grip * 0.52,
                length,
                0.01,
            ]);
        }
    });
    const reversers = deck.moving(
        [0, length - 0.012, -0.022],
        (batch) => {
            for (const x of spec.reverserOffsets ?? offsets) {
                batch.add(
                    box(0.01, 0.012, 0.055),
                    materials.metal,
                    [x, -0.012, -0.025],
                    [-0.45, 0, 0]
                );
                batch.add(
                    cylinder(0.008, 0.008, grip * 0.9, 10),
                    materials.darkMetal,
                    [x, -0.024, -0.052],
                    [0, 0, 1.571]
                );
            }
        },
        levers
    );
    deck.updaters.push(({ controls }) => {
        levers.rotation.x = lerpAngle(spec.idle, spec.full, controls.throttle);
        reversers.rotation.x = controls.reverseThrust * 1.35;
    });
    deck.drag(
        "推力手柄：上下拖动",
        deck.hit([span + 0.01, 0.07, 0.07], [0, length + 0.008, 0.012], levers),
        (amount, inputs) => ({ kind: "setThrottle", value: clamp(inputs.throttle + amount) }),
        (step, inputs) => ({ kind: "setThrottle", value: clamp(inputs.throttle + step * 0.05) })
    );
    deck.drag(
        "反推手柄：向上拖动打开反推，向下拖动收回（推力手柄须在慢车）",
        deck.hit([span + 0.01, 0.055, 0.045], [0, -0.02, -0.052], reversers),
        (amount, inputs) => ({
            kind: "setReverseThrust",
            value: clamp(inputs.reverseThrust + amount),
        }),
        (step, inputs) => ({
            kind: "setReverseThrust",
            value: clamp(inputs.reverseThrust + step * 0.5),
        })
    );
}
