/** Pivoting levers and wheels shared by both quadrants. */
import { Group, TorusGeometry } from "three";
import { box, cylinder, knob, StaticBatch, Triple } from "../cockpit/geometry";
import { clamp, Deck } from "./deck";
import type { Surface } from "./surface";

/** Lever angle about the lateral axis: positive leans aft. */
export const lerpAngle = (forward: number, aft: number, part: number) =>
    forward + (aft - forward) * clamp(part);

/** Point reached by a lever of `length` at `angle`, relative to its pivot. */
export const tip = (length: number, angle: number): [number, number] => [
    Math.cos(angle) * length,
    Math.sin(angle) * length,
];

export interface FlapLeverSpec {
    surface: Surface;
    x: number;
    pivot: Triple;
    length: number;
    /** Gate texts from fully retracted (forward) to fully extended. */
    gates: string[];
}

export function createFlapLever(deck: Deck, spec: FlapLeverSpec, degrees: number[]): void {
    const { materials } = deck;
    const [x, y, z] = spec.pivot;
    const lever = deck.moving(spec.pivot, (batch) => {
        batch.add(box(0.012, spec.length, 0.016), materials.metal, [0, spec.length / 2, 0]);
        batch.add(box(0.062, 0.022, 0.034, 0.008), materials.white, [0, spec.length, 0]);
        batch.add(box(0.066, 0.006, 0.038, 0.002), materials.darkMetal, [
            0,
            spec.length - 0.012,
            0,
        ]);
    });
    const count = spec.gates.length - 1;
    const angle = (index: number) => lerpAngle(-0.55, 0.65, index / count);
    const { surface } = spec;
    // Gate texts sit on the (level) quadrant cover right under the knob at each detent.
    const station = (index: number) =>
        surface.point(0, 0).z - (z + tip(spec.length, angle(index))[1]);
    const middle = (station(0) + station(count)) / 2;
    surface.paint.rect(spec.x, middle, 0.014, station(0) - station(count) + 0.03, "#0c0d0e");
    spec.gates.forEach((label, index) => {
        surface.paint.line(spec.x - 0.02, station(index), spec.x + 0.012, station(index));
        surface.paint.text(spec.x + 0.033, station(index), label, 0.012);
    });
    deck.updaters.push(({ controls }) => {
        let index = 0;
        for (let i = 1; i < degrees.length; i++) {
            if (Math.abs(controls.flapLever - degrees[i]) < 0.1) index = i;
        }
        lever.rotation.x = angle(index);
    });
    let travel = 0;
    deck.drag(
        "襟翼手柄：向下拖动放襟翼，向上拖动收襟翼",
        deck.hit([0.09, 0.07, 0.09], [0, spec.length, 0], lever),
        (amount) => {
            travel += amount;
            if (Math.abs(travel) < 0.12) return null;
            const direction = travel < 0 ? 1 : -1;
            travel = 0;
            return { kind: "stepFlaps", direction };
        },
        (step) => ({ kind: "stepFlaps", direction: step > 0 ? -1 : 1 })
    );
    deck.batch.add(box(0.05, 0.02, 0.02), materials.plastic, [x, y - 0.01, z]);
}

export function createSpeedBrake(deck: Deck, pivot: Triple, length: number): void {
    const { materials } = deck;
    const lever = deck.moving(pivot, (batch) => {
        batch.add(box(0.012, length, 0.018), materials.metal, [0, length / 2, 0]);
        batch.add(box(0.05, 0.028, 0.032, 0.01), materials.plastic, [0, length, 0]);
        batch.add(box(0.052, 0.004, 0.034), materials.white, [0, length + 0.015, 0]);
    });
    deck.updaters.push(({ controls }) => {
        lever.rotation.x = lerpAngle(-0.35, 0.65, controls.speedBrake);
        lever.position.y = pivot[1] + (controls.spoilersArmed ? 0.012 : 0);
    });
    deck.drag(
        "减速板手柄：向下拖动打开，向上拖动收回",
        deck.hit([0.08, 0.07, 0.09], [0, length, 0], lever),
        (amount, inputs) => ({
            kind: "setSpeedBrake",
            value: clamp(inputs.speedBrake - amount),
        }),
        (step, inputs) => ({ kind: "setSpeedBrake", value: clamp(inputs.speedBrake - step * 0.25) })
    );
}

/** Landing gear lever on a panel, with a wheel-shaped knob that slides between UP and DOWN. */
export function createGearLever(deck: Deck, surface: Surface, x: number, y: number): void {
    const { materials } = deck;
    const lever = deck.moving(surface.triple(x, y), (batch: StaticBatch) => {
        batch.add(knob(0.008, 0.055), materials.metal, [0, 0, 0.028]);
        batch.add(cylinder(0.029, 0.029, 0.02, 20), materials.white, [0, 0, 0.062], [0, 0, 1.571]);
        batch.add(
            cylinder(0.011, 0.011, 0.024, 12),
            materials.darkMetal,
            [0, 0, 0.062],
            [0, 0, 1.571]
        );
    });
    surface.paint.rect(x, y, 0.022, 0.14, "#0c0d0e", 0.008);
    surface.paint.text(x, y + 0.085, "LDG GEAR", 0.012);
    surface.paint.text(x + 0.036, y + 0.05, "UP", 0.012);
    surface.paint.text(x + 0.036, y - 0.05, "DOWN", 0.011);
    const centre = lever.position.clone();
    const down = surface.point(x, y - 0.05).sub(centre);
    deck.updaters.push(({ controls }) => {
        lever.position.copy(centre).addScaledVector(down, controls.gearDown ? 1 : -1);
    });
    deck.click("起落架手柄：点击收放", deck.hit([0.07, 0.08, 0.06], [0, 0, 0.055], lever), () => ({
        kind: "toggleGear",
    }));
}

/** The two black trim wheels with white index stripes beside the thrust levers. */
export function createTrimWheels(deck: Deck, pivot: Triple, halfWidth: number, radius: number) {
    const { materials } = deck;
    const wheels: Group = deck.moving(pivot, (batch) => {
        for (const side of [-1, 1]) {
            const x = side * halfWidth;
            batch.add(
                cylinder(radius, radius, 0.036, 32),
                materials.plastic,
                [x, 0, 0],
                [0, 0, 1.571]
            );
            batch.add(
                new TorusGeometry(radius, 0.006, 6, 40).rotateY(Math.PI / 2),
                materials.plastic,
                [x, 0, 0]
            );
            for (let i = 0; i < 6; i++) {
                const angle = (i * Math.PI) / 3;
                batch.add(
                    box(0.04, 0.012, 0.004),
                    materials.white,
                    [x, Math.cos(angle) * (radius + 0.005), Math.sin(angle) * (radius + 0.005)],
                    [angle - Math.PI / 2, 0, 0]
                );
            }
        }
    });
    deck.updaters.push(({ controls }) => {
        wheels.rotation.x = controls.elevatorTrim * 14;
    });
    for (const side of [-1, 1]) {
        deck.drag(
            "配平手轮：向上拖动机头下俯，向下拖动机头上仰",
            deck.hit([0.07, radius * 0.9, radius * 2], [side * halfWidth, radius * 0.8, 0], wheels),
            (amount) => ({ kind: "changeTrim", delta: -amount * 0.5 }),
            (step) => ({ kind: "changeTrim", delta: -step * 0.02 })
        );
    }
}

export function createParkingBrake(deck: Deck, surface: Surface, x: number, y: number): void {
    const { materials } = deck;
    surface.paint.text(x, y + 0.042, "PARK BRK", 0.011);
    surface.paint.text(x + 0.045, y, "ON", 0.01);
    const handle = deck.moving(surface.triple(x, y), (batch) => {
        batch.add(cylinder(0.018, 0.022, 0.02, 16), materials.darkMetal, [0, 0.01, 0]);
        batch.add(box(0.016, 0.022, 0.066, 0.006), materials.plastic, [0, 0.028, 0]);
        batch.add(box(0.017, 0.004, 0.02), materials.white, [0, 0.04, -0.02]);
    });
    deck.updaters.push(({ controls }) => {
        handle.rotation.y = controls.parkingBrake ? -Math.PI / 2 : 0;
    });
    deck.indicators.lamp(surface, x - 0.045, y, 0.016, 0.01, 0.001, ({ controls }) =>
        controls.parkingBrake ? 0xff2a1c : 0x101213
    );
    deck.click(
        "停机刹车：点击设置或松开",
        deck.hit([0.08, 0.05, 0.08], [0, 0.03, 0], handle),
        () => ({
            kind: "toggleParkingBrake",
        })
    );
}
