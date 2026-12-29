// T-tail: fin with rudder, and the tailplane with elevator on top of it.
import { Group, Vector3, type BufferGeometry } from "three";
import { surface, type SurfaceStation } from "../exterior/airfoil.ts";
import { mergedMesh } from "../exterior/geometry.ts";
import { hinge, type Hinge } from "../exterior/hinge.ts";
import type { Materials } from "./materials.ts";

const FIN = { thickness: 0.11, camber: 0, up: new Vector3(1, 0, 0) };
const PLANE = { thickness: 0.1, camber: 0, up: new Vector3(0, 1, 0) };
const RUDDER_CUT = 0.62;
const ELEVATOR_CUT = 0.64;

/** y, leading edge z, chord. */
function finStation(y: number): SurfaceStation {
    const t = (y - 0.05) / 0.9;
    return { leadingEdge: new Vector3(0, y, 4.2 + 0.54 * t), chord: 0.95 - 0.29 * t };
}

function planeStation(x: number): SurfaceStation {
    const t = Math.abs(x) / 1.5;
    return { leadingEdge: new Vector3(x, 0.975, 4.66 + 0.1 * t), chord: 0.62 - 0.22 * t };
}

export interface Tail {
    group: Group;
    elevator: Hinge;
    rudder: Hinge;
}

export function buildTail(materials: Materials): Tail {
    const group = new Group();
    const fin = [0.05, 0.5, 0.95].map(finStation);
    const plane = (xs: number[], from: number, to: number) =>
        surface(xs.map(planeStation), PLANE, from, to);
    const fixed: BufferGeometry[] = [
        surface(fin, FIN, 0, RUDDER_CUT),
        plane([-1.45, -0.7, 0, 0.7, 1.45], 0, ELEVATOR_CUT),
        plane([-1.5, -1.45], 0, 1),
        plane([1.45, 1.5], 0, 1),
    ];
    const axisPoint = (y: number) => {
        const at = finStation(y);
        return at.leadingEdge.add(new Vector3(0, 0, (RUDDER_CUT + 0.01) * at.chord));
    };
    const rudder = hinge(
        surface(fin, FIN, RUDDER_CUT + 0.005, 1.04),
        materials.white,
        axisPoint(0.05),
        axisPoint(0.95)
    );
    const elevatorZ = (x: number) => {
        const at = planeStation(x);
        return at.leadingEdge.add(new Vector3(0, 0, ELEVATOR_CUT * at.chord));
    };
    const elevator = hinge(
        plane([-1.43, 0, 1.43], ELEVATOR_CUT + 0.01, 1),
        materials.white,
        new Vector3(-1.43, 0.975, elevatorZ(0).z + 0.03),
        new Vector3(1.43, 0.975, elevatorZ(0).z + 0.03)
    );
    group.add(mergedMesh(fixed, materials.white), rudder.group, elevator.group);
    return { group, elevator, rudder };
}
