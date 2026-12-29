/** Cross sections, smooth lofts and thin lifting surfaces of the F-16 (body frame, metres). */
import { BufferGeometry, CatmullRomCurve3, Vector3 } from "three";
import { loft } from "../exterior/geometry";

/** z, half width, top y, bottom y, y of the widest line, exponent above, exponent below. */
export type Station = [number, number, number, number, number, number, number];

const AROUND = 40;

function sectionRing(station: Station): Vector3[] {
    const [z, half, top, bottom, waist, above, below] = station;
    return Array.from({ length: AROUND + 1 }, (_, i) => {
        const angle = (i / AROUND) * Math.PI * 2;
        const sine = Math.sin(angle);
        const cosine = Math.cos(angle);
        const power = 2 / (cosine >= 0 ? above : below);
        const x = half * Math.sign(sine) * Math.abs(sine) ** power;
        const reach = cosine >= 0 ? top - waist : waist - bottom;
        return new Vector3(x, waist + reach * Math.sign(cosine) * Math.abs(cosine) ** power, z);
    });
}

/** Loft through stations, smoothed lengthwise with a spline through every column. */
export function body(stations: Station[], steps = 4): BufferGeometry {
    const columns = [1, 2, 3, 4, 5, 6].map((column) => {
        const points = stations.map((s) => new Vector3(s[0], s[column], 0));
        return new CatmullRomCurve3(points, false, "centripetal").getPoints(
            (stations.length - 1) * steps
        );
    });
    const rings = columns[0].map((point, i) => {
        const values = columns.map((column) => column[i].y);
        return sectionRing([point.x, ...values] as Station);
    });
    return loft(rings);
}

/** Leading edge point and chord of one spanwise station. */
export type Rib = [number, number, number, number];

const CHORDWISE = [0, 0.03, 0.1, 0.25, 0.45, 0.7, 1];

/**
 * Thin biconvex surface between chord fractions `from` and `to`; `thickness` is relative to the
 * chord and `up` the direction of the thickness (+y for wings, +x for fins).
 */
export function blade(
    ribs: Rib[],
    thickness: number,
    from = 0,
    to = 1,
    up = new Vector3(0, 1, 0)
): BufferGeometry {
    const rings = ribs.map(([x, y, z, chord]) => {
        const point = (step: number, side: number) => {
            const t = from + (to - from) * CHORDWISE[step];
            const half = 2 * thickness * chord * Math.sqrt(t) * (1 - t) * 1.3;
            return new Vector3(x, y, z + t * chord).addScaledVector(up, side * (half + 0.004));
        };
        const last = CHORDWISE.length - 1;
        const upper = CHORDWISE.map((_, i) => point(last - i, 1));
        const lower = CHORDWISE.map((_, i) => point(i, -1));
        return [...upper, ...lower, upper[0].clone()];
    });
    return loft(rings);
}

/** Point on the chord line of a surface at a spanwise x, interpolated between two ribs. */
export function between(inner: Rib, outer: Rib, part: number): Rib {
    return inner.map((value, i) => value + (outer[i] - value) * part) as Rib;
}

export const chordPoint = ([x, y, z, chord]: Rib, fraction: number) =>
    new Vector3(x, y, z + chord * fraction);
