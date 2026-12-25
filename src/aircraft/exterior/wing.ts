// Strut-braced high wing with slotted flaps and ailerons.
import { Group, Vector3, type BufferGeometry, type Mesh } from "three";
import { surface, type SurfaceStation } from "./airfoil.ts";
import { fairedBar, mergedMesh } from "./geometry.ts";
import { hinge, type Hinge } from "./hinge.ts";
import type { Materials } from "./materials.ts";

const SHAPE = { thickness: 0.11, camber: 0.02, up: new Vector3(0, 1, 0) };
const CHORD_Y = 0.655;
const DIHEDRAL = Math.tan((1.7 * Math.PI) / 180);
const FLAP_CUT = 0.71;
const AILERON_CUT = 0.75;

export function wingStation(x: number): SurfaceStation {
    const taper = Math.min(1, Math.max(0, (Math.abs(x) - 2.6) / 2.75));
    const chord = 1.63 - 0.51 * taper;
    const leadingEdge = -0.4 + 0.36 * taper;
    return {
        leadingEdge: new Vector3(x, CHORD_Y + DIHEDRAL * Math.abs(x), leadingEdge),
        chord,
    };
}

/** Point on the chord line of the wing at a chord fraction. */
export function wingPoint(x: number, fraction: number): Vector3 {
    const station = wingStation(x);
    return station.leadingEdge.add(new Vector3(0, 0.012, fraction * station.chord));
}

export interface Wing {
    group: Group;
    /** Section above the cabin. */
    centre: Mesh;
    flaps: Hinge[];
    /** Left, right. */
    ailerons: [Hinge, Hinge];
}

export function buildWing(materials: Materials): Wing {
    const group = new Group();
    const skin: BufferGeometry[] = [];
    const tips: BufferGeometry[] = [];
    const flaps: Hinge[] = [];
    const ailerons: Hinge[] = [];
    const panel = (xs: number[], from: number, to: number) =>
        surface(xs.map(wingStation), SHAPE, from, to);

    // Kept separate: it runs through the cabin roof and is hidden from the pilot's eye.
    const centre = mergedMesh([panel([-0.6, 0.6], 0, 1)], materials.skin);
    for (const side of [-1, 1]) {
        const at = (...xs: number[]) => xs.map((x) => x * side);
        skin.push(panel(at(0.6, 2.6), 0, FLAP_CUT + 0.01));
        skin.push(panel(at(2.6, 2.7), 0, 1));
        skin.push(panel(at(2.7, 5.2), 0, AILERON_CUT));
        skin.push(panel(at(5.2, 5.35), 0, 1));

        // Rounded, slightly drooped tip fairing.
        const tipRings = [0, 0.07, 0.12, 0.15].map((offset, i) => {
            const station = wingStation(side * (5.35 + offset));
            const shrink = [1, 0.95, 0.82, 0.55][i];
            station.leadingEdge.z += (station.chord * (1 - shrink)) / 2;
            station.leadingEdge.y -= offset * 0.25;
            station.chord *= shrink;
            return station;
        });
        tips.push(surface(tipRings, { ...SHAPE, thickness: 0.1 }));

        // Hinge axes always point towards +x so that a positive angle lowers the trailing edge.
        const flapEnds = [
            wingPoint(side * 0.62, FLAP_CUT + 0.02),
            wingPoint(side * 2.58, FLAP_CUT + 0.02),
        ];
        if (side < 0) flapEnds.reverse();
        flaps.push(
            hinge(panel(at(0.62, 2.58), FLAP_CUT, 1), materials.skin, flapEnds[0], flapEnds[1])
        );
        const inner = wingPoint(side * 2.72, AILERON_CUT + 0.015);
        const outer = wingPoint(side * 5.18, AILERON_CUT + 0.015);
        const aileron = hinge(
            panel(at(2.72, 5.18), AILERON_CUT + 0.003, 1),
            materials.skin,
            side > 0 ? inner : outer,
            side > 0 ? outer : inner
        );
        ailerons.push(aileron);

        // Lift strut with small fairings at both ends.
        const low = new Vector3(side * 0.52, -0.55, -0.1);
        const high = new Vector3(side * 2.55, 0.68, 0.05);
        skin.push(fairedBar(low, high, 0.13, 0.05));
        skin.push(fairedBar(low, low.clone().lerp(high, 0.06), 0.18, 0.065));
        skin.push(fairedBar(high.clone().lerp(low, 0.05), high, 0.18, 0.06));
    }
    group.add(mergedMesh(skin, materials.skin), mergedMesh(tips, materials.navy));
    group.add(centre);
    for (const part of [...flaps, ...ailerons]) group.add(part.group);
    return { group, centre, flaps, ailerons: [ailerons[0], ailerons[1]] };
}
