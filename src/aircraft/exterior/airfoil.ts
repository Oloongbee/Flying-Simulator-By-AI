// Cambered airfoil sections and lofted lifting surfaces with chordwise cut ranges.
import { Vector3, type BufferGeometry } from "three";
import { loft, type UvFunction } from "./geometry.ts";

export interface SurfaceStation {
    /** Leading edge, chord runs towards +z. */
    leadingEdge: Vector3;
    chord: number;
}

export interface SectionShape {
    thickness: number;
    camber: number;
    /** Unit direction of "up" for the section: +y for wings, +x for the fin. */
    up: Vector3;
}

const POINTS = 14;

function halfThickness(t: number, thickness: number): number {
    return (
        5 *
        thickness *
        (0.2969 * Math.sqrt(t) - 0.126 * t - 0.3516 * t ** 2 + 0.2843 * t ** 3 - 0.1015 * t ** 4)
    );
}

function camberLine(t: number, camber: number): number {
    const peak = 0.4;
    return t < peak
        ? (camber / peak ** 2) * (2 * peak * t - t * t)
        : (camber / (1 - peak) ** 2) * (1 - 2 * peak + 2 * peak * t - t * t);
}

/** Closed section outline between chord fractions `from` and `to`; a cut nose is rounded. */
function outline(
    station: SurfaceStation,
    shape: SectionShape,
    from: number,
    to: number
): Vector3[] {
    const point = (t: number, side: number) => {
        let half = halfThickness(t, shape.thickness);
        if (from > 0) {
            const nose = Math.min(1, (t - from) / ((to - from) * 0.3));
            half *= Math.sqrt(Math.max(0, nose * (2 - nose)));
        }
        return station.leadingEdge
            .clone()
            .addScaledVector(shape.up, (camberLine(t, shape.camber) + side * half) * station.chord)
            .add(new Vector3(0, 0, t * station.chord));
    };
    const fraction = (i: number) =>
        from + ((to - from) * (1 - Math.cos((i / POINTS) * Math.PI))) / 2;
    const upper = Array.from({ length: POINTS + 1 }, (_, i) => point(fraction(POINTS - i), 1));
    const lower = Array.from({ length: POINTS }, (_, i) => point(fraction(i + 1), -1));
    // Repeat the trailing point so that the trailing edge keeps a crease.
    return [...upper, ...lower, point(to, 1)];
}

export function surface(
    stations: SurfaceStation[],
    shape: SectionShape,
    from = 0,
    to = 1,
    uvOf?: UvFunction
): BufferGeometry {
    return loft(
        stations.map((station) => outline(station, shape, from, to)),
        uvOf
    );
}
