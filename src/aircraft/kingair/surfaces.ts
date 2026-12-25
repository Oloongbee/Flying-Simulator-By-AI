// Low wing with winglets, T-tail, ventral strakes and all movable surfaces.
import { BufferGeometry, Group, Vector3 } from "three";
import { surface, type SectionShape, type SurfaceStation } from "../exterior/airfoil.ts";
import { hinge, type Hinge } from "../exterior/hinge.ts";
import { GOLD, GREEN, GREY, merge, tint, WHITE, type Materials } from "./paint.ts";

const wingY = (x: number) => -0.45 + Math.abs(x) * 0.105;

function wingStation(x: number): SurfaceStation {
    const span = Math.abs(x);
    const inner = span <= 2.6;
    const t = inner ? span / 2.6 : (span - 2.6) / 5.95;
    const leading = inner ? -0.98 + 0.14 * t : -0.84 + 0.48 * t;
    const chord = inner ? 2.25 - 0.27 * t : 1.98 - 0.98 * t;
    return { leadingEdge: new Vector3(x, wingY(x), leading), chord };
}

const WING: SectionShape = { thickness: 0.13, camber: 0.02, up: new Vector3(0, 1, 0) };
const TAIL: SectionShape = { thickness: 0.09, camber: 0, up: new Vector3(0, 1, 0) };
const FIN: SectionShape = { thickness: 0.1, camber: 0, up: new Vector3(1, 0, 0) };

function at(station: SurfaceStation, fraction: number): Vector3 {
    return station.leadingEdge.clone().add(new Vector3(0, 0, station.chord * fraction));
}

function station(x: number, y: number, z: number, chord: number): SurfaceStation {
    return { leadingEdge: new Vector3(x, y, z), chord };
}

export interface Surfaces {
    group: Group;
    /** Left, right. */
    flaps: Hinge[];
    ailerons: Hinge[];
    elevators: Hinge[];
    rudder: Hinge;
}

export function buildSurfaces(materials: Materials): Surfaces {
    const fixed: BufferGeometry[] = [];
    const movable: Hinge[] = [];
    const move = (parts: BufferGeometry[], start: Vector3, end: Vector3) => {
        const result = hinge(merge(parts), materials.paint, start, end);
        movable.push(result);
        return result;
    };
    const flaps: Hinge[] = [];
    const ailerons: Hinge[] = [];
    const elevators: Hinge[] = [];
    for (const side of [-1, 1]) {
        const span = (from: number, to: number) => [
            wingStation(side * from),
            wingStation(side * to),
        ];
        const piece = (from: number, to: number, begin: number, end: number, colour = WHITE) =>
            tint(surface(span(from, to), WING, begin, end), colour);
        fixed.push(
            piece(0, 2.6, 0, 0.72),
            piece(2.6, 8.55, 0, 0.72),
            piece(0, 0.85, 0.72, 1),
            piece(2.15, 2.6, 0.72, 1),
            piece(2.6, 3.05, 0.72, 1),
            piece(8.35, 8.55, 0.72, 1),
            // De-ice boot along the outer leading edge.
            piece(3.1, 8.45, 0, 0.06, 0x2a2c2e)
        );
        // Both hinge ends are ordered along +x so that a positive angle lowers the trailing edge.
        const line = (from: number, to: number) => {
            const ends = [side * from, side * to].sort((a, b) => a - b);
            return ends.map((x) => at(wingStation(x), 0.73)) as [Vector3, Vector3];
        };
        flaps.push(
            move(
                [piece(0.87, 2.13, 0.735, 1, GREY), piece(3.07, 5.33, 0.735, 1, GREY)],
                ...line(0.87, 5.33)
            )
        );
        ailerons.push(move([piece(5.37, 8.33, 0.735, 1, GREY)], ...line(5.37, 8.33)));

        const winglet = [
            station(side * 8.55, wingY(8.55), wingStation(8.55).leadingEdge.z, 1.0),
            station(side * 8.68, wingY(8.55) + 0.12, -0.2, 0.82),
            station(side * 8.83, wingY(8.55) + 0.66, 0.2, 0.42),
        ];
        fixed.push(tint(surface(winglet, FIN), GREEN));

        const root = station(side * 0.02, 2.42, 7.08, 1.3);
        const tip = station(side * 2.8, 2.45, 7.75, 0.78);
        fixed.push(tint(surface([root, tip], TAIL, 0, 0.62), WHITE));
        const ends = side < 0 ? [tip, root] : [root, tip];
        elevators.push(
            move(
                [tint(surface([root, tip], TAIL, 0.63, 1), GREY)],
                at(ends[0], 0.63),
                at(ends[1], 0.63)
            )
        );

        // Ventral strake under the aft fuselage.
        fixed.push(
            tint(
                surface(
                    [station(side * 0.24, 0.0, 4.9, 1.7), station(side * 0.46, -0.45, 5.75, 0.75)],
                    { ...FIN, thickness: 0.05 }
                ),
                GREEN
            )
        );
    }

    const fin = [
        station(0, 0.66, 4.55, 2.95),
        station(0, 1.05, 5.55, 2.1),
        station(0, 2.42, 6.95, 1.35),
    ];
    fixed.push(tint(surface(fin.slice(0, 2), FIN, 0, 0.66), WHITE));
    fixed.push(tint(surface(fin.slice(1), FIN, 0, 0.66), GREEN));
    fixed.push(
        tint(
            surface(
                [station(0, 1.12, 5.6, 2.05), station(0, 1.22, 5.72, 1.98)],
                { ...FIN, thickness: 0.112 },
                0,
                0.66
            ),
            GOLD
        )
    );
    // Bullet fairing where the tailplane meets the fin.
    fixed.push(
        tint(
            surface([station(0, 2.36, 6.75, 1.75), station(0, 2.52, 7.05, 1.3)], {
                ...FIN,
                thickness: 0.16,
            }),
            GREEN
        )
    );
    const rudder = move(
        [tint(surface(fin, FIN, 0.67, 1), GREEN)],
        at(fin[0], 0.67),
        at(fin[2], 0.67)
    );

    const group = new Group();
    const body = hinge(merge(fixed), materials.paint, new Vector3(), new Vector3(1, 0, 0));
    group.add(body.group, ...movable.map((part) => part.group));
    return { group, flaps, ailerons, elevators, rudder };
}
