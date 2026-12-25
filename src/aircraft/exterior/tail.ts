// Horizontal tail with trim tab, swept fin with dorsal fillet and rudder.
import { Group, Vector3, type BufferGeometry } from "three";
import { surface, type SurfaceStation } from "./airfoil.ts";
import { loft, mergedMesh } from "./geometry.ts";
import { hinge, type Hinge } from "./hinge.ts";
import type { Materials } from "./materials.ts";

const FLAT = { thickness: 0.09, camber: 0, up: new Vector3(0, 1, 0) };
const UPRIGHT = { thickness: 0.085, camber: 0, up: new Vector3(1, 0, 0) };
const HINGE_Z = 5.05;
const TAIL_Y = 0.08;

/** Horizontal tail leading edge and trailing edge at span position x. */
function tailPlan(x: number): { front: number; rear: number } {
    const t = Math.abs(x) / 1.7;
    return { front: 4.3 + 0.36 * t, rear: 5.55 - 0.1 * t };
}

function tailStation(x: number, from: number, to: number): SurfaceStation {
    return { leadingEdge: new Vector3(x, TAIL_Y, from), chord: to - from };
}

function finUv(point: Vector3): [number, number] {
    return [(point.z - 3.6) / 2.5, point.y / 1.6];
}

/** y, leading edge z, rudder hinge z, trailing edge z. */
const FIN = [
    [0.14, 4.25, 5.22, 5.8],
    [0.3, 4.4, 5.25, 5.84],
    [1.25, 5.12, 5.5, 5.93],
    [1.38, 5.24, 5.55, 5.93],
    [1.43, 5.38, 5.58, 5.88],
];

export interface Tail {
    group: Group;
    elevator: Hinge;
    rudder: Hinge;
    trimTab: Hinge;
}

export function buildTail(materials: Materials): Tail {
    const fixed: BufferGeometry[] = [];
    const moving: BufferGeometry[] = [];

    // Stabiliser ahead of the hinge line, rounded tips.
    for (const side of [-1, 1]) {
        const stations = [0, 1.5, 1.66, 1.72].map((x, i) => {
            const { front } = tailPlan(x);
            const inset = [0, 0, 0.06, 0.2][i];
            return tailStation(side * x, front + inset, HINGE_Z - 0.012);
        });
        fixed.push(surface(stations, FLAT));
    }

    // Elevator: both halves share one hinge; the right half leaves a notch for the trim tab.
    const tabFront = 5.33;
    const elevatorPanel = (x0: number, x1: number, rearLimit?: number) =>
        surface(
            [x0, x1].map((x) =>
                tailStation(
                    x,
                    HINGE_Z,
                    rearLimit ?? tailPlan(x).rear - (Math.abs(x) > 1.65 ? 0.05 : 0)
                )
            ),
            FLAT
        );
    moving.push(elevatorPanel(-1.7, -0.14), elevatorPanel(0.14, 0.2));
    moving.push(elevatorPanel(0.2, 1.05, tabFront), elevatorPanel(1.05, 1.7));
    const elevatorGeometry = mergedMesh(moving, materials.skin).geometry;
    const elevator = hinge(
        elevatorGeometry,
        materials.skin,
        new Vector3(-1.7, TAIL_Y, HINGE_Z),
        new Vector3(1.7, TAIL_Y, HINGE_Z)
    );
    const tabGeometry = surface(
        [0.21, 1.04].map((x) => tailStation(x, tabFront + 0.006, tailPlan(x).rear)),
        FLAT
    );
    const trimTab = hinge(
        tabGeometry,
        materials.navy,
        new Vector3(0.21, TAIL_Y, tabFront),
        new Vector3(1.04, TAIL_Y, tabFront)
    );
    // The tab rides on the elevator.
    trimTab.group.position.sub(elevator.group.position);
    elevator.group.add(trimTab.group);

    const finStation = (y: number, from: number, to: number): SurfaceStation => ({
        leadingEdge: new Vector3(0, y, from),
        chord: to - from,
    });
    const fin = surface(
        FIN.map(([y, front, post]) => finStation(y, front, post - 0.012)),
        UPRIGHT,
        0,
        1,
        finUv
    );
    // Dorsal fillet blending the fin into the tailcone.
    const dorsalRing = (z: number, base: number, height: number, width: number) => [
        new Vector3(width, base, z),
        new Vector3(width * 0.3, base + height * 0.6, z),
        new Vector3(0, base + height, z),
        new Vector3(-width * 0.3, base + height * 0.6, z),
        new Vector3(-width, base, z),
        new Vector3(width, base, z),
    ];
    const dorsal = loft(
        [
            dorsalRing(2.9, 0.26, 0.01, 0.015),
            dorsalRing(3.7, 0.2, 0.11, 0.035),
            dorsalRing(4.3, 0.17, 0.22, 0.05),
            dorsalRing(4.65, 0.17, 0.5, 0.035),
        ],
        finUv
    );
    const rudderGeometry = surface(
        FIN.map(([y, , post, rear]) => finStation(y, post, rear)),
        UPRIGHT,
        0,
        1,
        finUv
    );
    const rudder = hinge(
        rudderGeometry,
        materials.fin,
        new Vector3(0, FIN[0][0], FIN[0][2]),
        new Vector3(0, FIN[3][0], FIN[3][2])
    );

    const group = new Group();
    group.add(mergedMesh(fixed, materials.skin), mergedMesh([fin, dorsal], materials.fin));
    group.add(elevator.group, rudder.group);
    return { group, elevator, rudder, trimTab };
}
