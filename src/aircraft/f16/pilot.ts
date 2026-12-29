/** Bubble canopy, its single rear bow, cockpit tub and the seated pilot (all hidden from inside). */
import { CapsuleGeometry, SphereGeometry, TorusGeometry, Vector3 } from "three";
import { loft, rod } from "../exterior/geometry";
import type { Rig } from "../airliner/rig";
import { DARK_GREY, type Materials } from "./paint";

/** z, half width at the sill, sill y, crown y. */
const CANOPY = [
    [-5.45, 0.02, 0.48, 0.5],
    [-5.1, 0.25, 0.47, 0.76],
    [-4.6, 0.38, 0.45, 1.08],
    [-4.0, 0.45, 0.45, 1.29],
    [-3.45, 0.47, 0.47, 1.3],
    [-2.9, 0.45, 0.5, 1.16],
    [-2.4, 0.36, 0.56, 0.93],
    [-1.9, 0.14, 0.66, 0.76],
];

function arch([z, half, sill, crown]: number[], points = 20): Vector3[] {
    return Array.from({ length: points + 1 }, (_, i) => {
        const angle = (i / points) * Math.PI;
        const lift = Math.sin(angle) ** 0.85;
        return new Vector3(-Math.cos(angle) * half, sill + (crown - sill) * lift, z);
    });
}

export function buildPilot(rig: Rig, materials: Materials): void {
    const { paint, dark, suit, helmet, glass } = materials;
    const nose = { layer: "nose" as const };
    const bubble = loft(CANOPY.map((station) => arch(station)));
    rig.add(bubble, glass, undefined, nose);
    // Frame bow behind the seat and the sill rails.
    const bow = arch([-2.95, 0.46, 0.5, 1.19], 12);
    for (let i = 0; i < bow.length - 1; i++) {
        rig.add(rod(bow[i], bow[i + 1], 0.028, 6), paint, undefined, {
            layer: "nose",
            colour: DARK_GREY,
        });
    }
    for (const side of [0, 20]) {
        for (let i = 0; i < CANOPY.length - 1; i++) {
            const [from, to] = [arch(CANOPY[i])[side], arch(CANOPY[i + 1])[side]];
            rig.add(rod(from, to, 0.022, 6), paint, undefined, {
                layer: "nose",
                colour: DARK_GREY,
            });
        }
    }
    const at = (x: number, y: number, z: number) => new Vector3(x, y, z);
    // Seat back, headrest and instrument hood.
    rig.add(rod(at(0, 0.4, -3.6), at(0, 0.98, -3.38), 0.16, 8), dark, undefined, nose);
    rig.add(rod(at(0, 0.45, -4.75), at(0, 0.62, -4.55), 0.22, 10), dark, undefined, nose);
    rig.add(
        new CapsuleGeometry(0.17, 0.26, 4, 12).rotateX(0.35).translate(0, 0.6, -3.77),
        suit,
        undefined,
        nose
    );
    for (const side of [-1, 1]) {
        rig.add(
            rod(at(side * 0.19, 0.72, -3.77), at(side * 0.22, 0.52, -4.05), 0.055, 8),
            suit,
            undefined,
            nose
        );
    }
    rig.add(new SphereGeometry(0.145, 20, 14).translate(0, 0.95, -3.83), helmet, undefined, nose);
    // Visor and oxygen mask.
    const visor = new SphereGeometry(0.15, 16, 8, Math.PI * 1.15, Math.PI * 0.7, 1.15, 0.55);
    rig.add(visor.translate(0, 0.95, -3.832), dark, undefined, nose);
    rig.add(new SphereGeometry(0.065, 10, 8).translate(0, 0.87, -3.94), dark, undefined, nose);
    const ring = new TorusGeometry(0.05, 0.012, 6, 12);
    rig.add(ring.rotateX(0.6).translate(0, 0.8, -3.9), dark, undefined, nose);
}
