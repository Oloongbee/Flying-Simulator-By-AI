/** Tub, sills, the single bow behind the pilot, seat and the pilot's lap (eye-relative metres). */
import { CapsuleGeometry, Quaternion, Vector3 } from "three";
import { box, type Triple } from "../cockpit/geometry";
import type { Deck } from "../flightdeck/deck";
import { beam, panelQuad } from "../flightdeck/shell";

export const FLOOR = -1.12;

/** Right-hand sill from behind the seat to the glareshield. */
const SILL: Triple[] = [
    [0.36, -0.22, 0.55],
    [0.5, -0.31, 0.15],
    [0.49, -0.3, -0.3],
    [0.36, -0.25, -0.62],
    [0.24, -0.215, -0.8],
];

export function createTub(deck: Deck): void {
    const { batch, materials } = deck;
    for (const side of [-1, 1]) {
        const sill = SILL.map(([x, y, z]): Triple => [x * side, y, z]);
        const low = sill.map(([x, , z]): Triple => [x * 0.9, FLOOR, z]);
        for (let i = 0; i < sill.length - 1; i++) {
            batch.add(panelQuad(low[i], low[i + 1], sill[i + 1], sill[i]), materials.wall);
            batch.add(beam(sill[i], sill[i + 1], 0.035), materials.plastic);
        }
    }
    const right = SILL[SILL.length - 1];
    batch.add(
        panelQuad([-right[0], FLOOR, right[2]], [right[0], FLOOR, right[2]], right, [
            -right[0],
            right[1],
            right[2],
        ]),
        materials.wall
    );
    batch.add(
        panelQuad(
            [-0.46, FLOOR, 0.55],
            [0.46, FLOOR, 0.55],
            [0.46, FLOOR, -0.8],
            [-0.46, FLOOR, -0.8]
        ),
        materials.carpet
    );
    batch.add(
        panelQuad(
            [0.36, FLOOR, 0.55],
            [-0.36, FLOOR, 0.55],
            [-0.36, -0.22, 0.55],
            [0.36, -0.22, 0.55]
        ),
        materials.wall
    );
    // The bow of the canopy frame, behind the head.
    const arch = Array.from({ length: 15 }, (_, i) => {
        const angle = (i / 14) * Math.PI;
        return new Vector3(
            -Math.cos(angle) * 0.47,
            -0.27 + Math.sin(angle) ** 0.85 * 0.58,
            0.42
        ).toArray();
    });
    for (let i = 0; i < arch.length - 1; i++) {
        batch.add(beam(arch[i], arch[i + 1], 0.035, 0.03), materials.plastic);
    }
}

export function createSeat(deck: Deck): void {
    const { batch, materials } = deck;
    const limb = (radius: number, from: Triple, to: Triple) => {
        const start = new Vector3(...from);
        const along = new Vector3(...to).sub(start);
        const geometry = new CapsuleGeometry(radius, along.length(), 4, 14);
        geometry.translate(0, along.length() / 2, 0);
        const bend = along.clone().normalize();
        geometry.applyQuaternion(new Quaternion().setFromUnitVectors(new Vector3(0, 1, 0), bend));
        return geometry.translate(start.x, start.y, start.z);
    };
    // Reclined seat: cushion, back, headrest and side rails.
    batch.add(box(0.36, 0.09, 0.36, 0.04), materials.seat, [0, -0.83, 0.02], [0.12, 0, 0]);
    batch.add(box(0.38, 0.62, 0.11, 0.05), materials.seat, [0, -0.5, 0.33], [0.5, 0, 0]);
    batch.add(box(0.2, 0.2, 0.1, 0.04), materials.seat, [0, -0.06, 0.45], [0.2, 0, 0]);
    for (const side of [-1, 1]) {
        const x = side * 0.215;
        batch.add(beam([x, -0.82, 0.16], [x, -0.14, 0.52], 0.04), materials.darkMetal);
        batch.add(box(0.05, 0.1, 0.4, 0.015), materials.darkMetal, [x, -0.86, 0.0]);
        // Legs in the flight suit, knees up towards the panel.
        batch.add(
            limb(0.062, [side * 0.09, -0.74, 0.04], [side * 0.14, -0.6, -0.36]),
            materials.seat
        );
        batch.add(
            limb(0.05, [side * 0.14, -0.6, -0.38], [side * 0.15, -0.98, -0.62]),
            materials.seat
        );
        batch.add(box(0.1, 0.09, 0.2, 0.03), materials.plastic, [side * 0.15, -1.06, -0.68]);
        // Lap belt.
        batch.add(
            box(0.14, 0.012, 0.045, 0.004),
            materials.darkMetal,
            [side * 0.11, -0.665, 0.02],
            [0, side * 0.3, side * 0.2]
        );
    }
    batch.add(box(0.06, 0.03, 0.05, 0.008), materials.metal, [0, -0.68, 0.02]);
    // Ejection handle between the knees.
    batch.add(box(0.075, 0.018, 0.018, 0.008), materials.red, [0, -0.77, -0.16]);
}
