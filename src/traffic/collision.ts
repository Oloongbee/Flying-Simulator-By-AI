/** Whether two aircraft touch, as crosses of fuselage and wing. */
import { Quaternion, Vector3 } from "three";
import type { AircraftSpec, AircraftState } from "../core/types";

const inverse = new Quaternion();
const point = new Vector3();

/** Points of one aircraft that lie inside the fuselage or the wing of the other. */
function reaches(from: AircraftState, spec: AircraftSpec, to: AircraftState, other: AircraftSpec) {
    const half = spec.length / 2;
    const span = spec.wingSpan / 2;
    const width = other.length * 0.055 + 0.4;
    inverse.copy(to.orientation).invert();
    const corners = [
        [0, 0, -half],
        [0, 0, -half / 2],
        [0, 0, half / 2],
        [0, 0, half],
        [-span, 0, 0],
        [-span / 2, 0, 0],
        [span / 2, 0, 0],
        [span, 0, 0],
    ];
    return corners.some(([x, y, z]) => {
        point.set(x, y, z).applyQuaternion(from.orientation).add(from.position);
        point.sub(to.position).applyQuaternion(inverse);
        if (Math.abs(point.y) > width) return false;
        const body = Math.abs(point.x) < width && Math.abs(point.z) < other.length / 2;
        const wing =
            Math.abs(point.x) < other.wingSpan / 2 && Math.abs(point.z) < other.length * 0.08;
        return body || wing;
    });
}

export function collide(
    first: AircraftState,
    firstSpec: AircraftSpec,
    second: AircraftState,
    secondSpec: AircraftSpec
): boolean {
    const near =
        (firstSpec.length + firstSpec.wingSpan + secondSpec.length + secondSpec.wingSpan) / 2;
    if (first.position.distanceToSquared(second.position) > near * near) return false;
    return (
        reaches(first, firstSpec, second, secondSpec) ||
        reaches(second, secondSpec, first, firstSpec)
    );
}
