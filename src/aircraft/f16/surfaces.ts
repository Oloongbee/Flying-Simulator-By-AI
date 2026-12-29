/** Wing, fin and tail surfaces with their hinged parts. */
import { Vector3, type Bone, type BufferGeometry } from "three";
import { loft } from "../exterior/geometry";
import type { Rig } from "../airliner/rig";
import { DARK_GREY, GREY, LIGHT, type Materials } from "./paint";
import { between, blade, chordPoint, type Rib } from "./shapes";

export interface Control {
    bone: Bone;
    axis: Vector3;
    side: number;
}

export interface Surfaces {
    flaperons: Control[];
    leadingFlaps: Control[];
    stabilators: Control[];
    rudder: Control;
    brakes: Control[];
}

const DIHEDRAL = 0;
const ROOT: Rib = [0.9, DIHEDRAL, -1.95, 4.35];
const TIP: Rib = [4.78, DIHEDRAL, 1.3, 1.1];
const spanAt = (x: number) => between(ROOT, TIP, (x - ROOT[0]) / (TIP[0] - ROOT[0]));

export function buildSurfaces(rig: Rig, materials: Materials): Surfaces {
    const { paint } = materials;
    const add = (geometry: BufferGeometry, colour: number, bone?: Bone) =>
        rig.add(geometry, paint, bone, { colour });

    /** A movable part hinged along a line; positive angle moves the trailing edge down/right. */
    const hinged = (from: Vector3, to: Vector3, side: number): Control => {
        const axis = to.clone().sub(from).normalize();
        return { bone: rig.bone(from), axis, side };
    };

    const flaperons: Control[] = [];
    const leadingFlaps: Control[] = [];
    const stabilators: Control[] = [];
    const brakes: Control[] = [];

    for (const side of [-1, 1]) {
        const mirrored = (rib: Rib): Rib => [side * rib[0], rib[1], rib[2], rib[3]];
        const panel = (xs: number[], from: number, to: number) =>
            blade(
                xs.map((x) => mirrored(spanAt(x))),
                0.022,
                from,
                to
            );
        // Hinge axes point to +x so that a positive angle lowers the trailing edge.
        const hingeLine = (inner: number, outer: number, fraction: number) => {
            const ends = [inner, outer].map((x) => chordPoint(mirrored(spanAt(x)), fraction));
            if (side < 0) ends.reverse();
            return hinged(ends[0], ends[1], side);
        };
        add(panel([0.9, 1.3], 0, 1), GREY);
        add(panel([1.3, 3.7], 0.16, 0.76), GREY);
        add(panel([3.7, 4.78], 0.16, 1), GREY);
        const flap = hingeLine(1.3, 3.7, 0.765);
        add(panel([1.32, 3.68], 0.765, 1), LIGHT, flap.bone);
        flaperons.push(flap);
        const lead = hingeLine(1.3, 4.72, 0.16);
        add(panel([1.32, 3, 4.72], 0, 0.157), DARK_GREY, lead.bone);
        leadingFlaps.push(lead);
        // Tip rail, empty.
        add(
            blade(
                [
                    [side * 4.74, 0, 0.9, 1.3],
                    [side * 4.9, 0, 0.9, 1.3],
                ],
                0.03
            ),
            DARK_GREY
        );
        const rail = loft(
            [
                [0.35, 0.015],
                [0.75, 0.06],
                [2.7, 0.06],
                [2.95, 0.03],
            ].map(([z, radius]) =>
                Array.from({ length: 9 }, (_, i) => {
                    const angle = (i / 8) * Math.PI * 2;
                    return new Vector3(
                        side * 4.91 + Math.cos(angle) * radius * 1.15,
                        Math.sin(angle) * radius,
                        z
                    );
                })
            )
        );
        add(rail, GREY);

        // All-moving stabilator with some anhedral.
        const pivot = new Vector3(side * 0.95, -0.02, 4.55);
        const stabilator = hinged(
            side > 0 ? pivot : new Vector3(-2.9, -0.32, 4.55),
            side > 0 ? new Vector3(2.9, -0.32, 4.55) : pivot,
            side
        );
        stabilator.bone.position.copy(pivot);
        add(
            blade(
                [
                    [side * 0.98, -0.02, 3.45, 2.2],
                    [side * 2.85, -0.34, 4.95, 0.95],
                ],
                0.022
            ),
            LIGHT,
            stabilator.bone
        );
        stabilators.push(stabilator);

        // Split speed brake: an upper and a lower half on each side of the nozzle.
        for (const half of [-1, 1]) {
            const hinge = new Vector3(side * 0.82, -0.02 + half * 0.07, 5.05);
            const brake: Control = {
                bone: rig.bone(hinge),
                axis: new Vector3(1, 0, 0),
                side: half,
            };
            const plate = loft(
                [0, half * 0.035].map((lift) =>
                    [
                        [-0.19, 0],
                        [0.19, 0],
                        [0.14, 0.72],
                        [-0.14, 0.72],
                        [-0.19, 0],
                    ].map(
                        ([x, z]) =>
                            new Vector3(hinge.x + x, hinge.y + lift - half * z * 0.05, hinge.z + z)
                    )
                )
            );
            add(plate, GREY, brake.bone);
            brakes.push(brake);
        }
    }

    // Fin and rudder.
    const across = new Vector3(1, 0, 0);
    const low: Rib = [0, 0.85, 1.9, 3.35];
    const high: Rib = [0, 2.93, 4.55, 1.15];
    const foot = between(low, high, 0.12);
    add(blade([low, foot, high], 0.024, 0, 0.72, across), GREY);
    add(blade([low, foot], 0.024, 0.72, 1, across), GREY);
    add(blade([between(low, high, 0.94), high], 0.024, 0.72, 1, across), DARK_GREY);
    const hingeFrom = chordPoint(foot, 0.73);
    const rudder = hinged(hingeFrom, chordPoint(between(low, high, 0.94), 0.73), 1);
    add(blade([foot, between(low, high, 0.93)], 0.024, 0.73, 1, across), LIGHT, rudder.bone);
    // Fin root extension running forward along the spine.
    add(
        blade(
            [
                [0, 0.7, 0.8, 1.6],
                [0, 1.12, 2.3, 0.5],
            ],
            0.02,
            0,
            1,
            across
        ),
        GREY
    );
    return { flaperons, leadingFlaps, stabilators, rudder, brakes };
}
