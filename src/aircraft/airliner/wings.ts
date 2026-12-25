// Wing with its high-lift devices, spoilers and winglets, tailplane and fin.
import { Vector3, type Bone, type BufferGeometry } from "three";
import { surface, type SurfaceStation } from "../exterior/airfoil.ts";
import { loft, type UvFunction } from "../exterior/geometry.ts";
import type { Materials } from "./materials.ts";
import type { Rig } from "./rig.ts";
import type { AirlinerConfig, PanelStation } from "./types.ts";

const UP = new Vector3(0, 1, 0);
const CAMBER = 0.018;

/** A movable surface: bone at the hinge and the axis it turns about. */
export interface Surface {
    bone: Bone;
    axis: Vector3;
    home: Vector3;
    side: number;
}

export interface Airframe {
    flaps: (Surface & { chord: number })[];
    ailerons: Surface[];
    slats: Surface[];
    spoilers: Surface[];
    elevators: Surface[];
    rudder: Surface;
    stabiliser: Bone;
}

/** Station interpolated at span position x, mirrored to `side`. */
export function panelAt(stations: PanelStation[], x: number, side: number): SurfaceStation {
    let i = 0;
    while (i < stations.length - 2 && stations[i + 1][0] < x) i++;
    const [a, b] = [stations[i], stations[i + 1]];
    const t = (x - a[0]) / (b[0] - a[0]);
    const mix = (k: number) => a[k] + (b[k] - a[k]) * t;
    return { leadingEdge: new Vector3(side * x, mix(1), mix(2)), chord: mix(3) };
}

const chordPoint = (station: SurfaceStation, fraction: number, lift = 0) =>
    station.leadingEdge.clone().add(new Vector3(0, lift * station.chord, fraction * station.chord));

/** Stations of the sub-range [from, to], keeping any planform breaks inside it. */
function span(stations: PanelStation[], from: number, to: number, side: number) {
    const inner = stations.map((s) => s[0]).filter((x) => x > from + 0.01 && x < to - 0.01);
    return [from, ...inner, to].map((x) => panelAt(stations, x, side));
}

function movable(rig: Rig, start: Vector3, end: Vector3, side: number, parent?: Bone): Surface {
    const bone = rig.bone(start, parent);
    const axis = end.clone().sub(start).normalize();
    // Positive rotation must always lower the trailing edge.
    if (axis.x < 0) axis.negate();
    return { bone, axis, home: bone.position.clone(), side };
}

export function turn(surfacePart: Surface, angle: number): void {
    surfacePart.bone.quaternion.setFromAxisAngle(surfacePart.axis, angle);
}

/** Upper surface height of the section as a chord fraction. */
const upper = (t: number, thickness: number) =>
    5 * thickness * (0.2969 * Math.sqrt(t) - 0.126 * t - 0.3516 * t ** 2 + 0.2843 * t ** 3) +
    (CAMBER / 0.36) * (0.2 + 0.8 * t - t * t);

function buildWing(rig: Rig, materials: Materials, config: AirlinerConfig, side: number) {
    const { stations, thickness, flaps, ailerons, slats, winglet } = config.wing;
    const shape = { thickness, camber: CAMBER, up: UP };
    const rootX = stations[0][0];
    const tipX = stations[stations.length - 1][0];
    const frame: Pick<Airframe, "flaps" | "ailerons" | "slats" | "spoilers"> = {
        flaps: [],
        ailerons: [],
        slats: [],
        spoilers: [],
    };

    // Fixed structure: the chord stops short wherever a trailing-edge surface sits.
    const cuts = [rootX, ...flaps.flat(), ...ailerons.flat(), tipX].sort((a, b) => a - b);
    const fixed: BufferGeometry[] = [surface(span(stations, 0, rootX, side), shape, 0, 1)];
    for (let i = 0; i < cuts.length - 1; i++) {
        const [from, to] = [cuts[i], cuts[i + 1]];
        if (to - from < 0.02) continue;
        const covers = ([a, b]: [number, number]) => from >= a - 0.01 && to <= b + 0.01;
        const chordEnd = flaps.some(covers) ? 0.73 : ailerons.some(covers) ? 0.755 : 1;
        fixed.push(surface(span(stations, from, to, side), shape, 0, chordEnd));
    }
    for (const part of fixed) rig.add(part, materials.wing);

    for (const [from, to] of flaps) {
        const sections = span(stations, from, to, side);
        const ends = [sections[0], sections[sections.length - 1]];
        const [start, end] = ends.map((s) => chordPoint(s, 0.75));
        const flap = movable(rig, start, end, side);
        rig.add(surface(sections, shape, 0.735, 1), materials.wing, flap.bone);
        frame.flaps.push({ ...flap, chord: (ends[0].chord + ends[1].chord) * 0.13 });
        for (const x of config.wing.flapTracks) {
            if (x < from || x > to) continue;
            const station = panelAt(stations, x, side);
            const under = (fraction: number, drop: number) =>
                chordPoint(station, fraction, -thickness * drop);
            rig.add(canoe(under(0.45, 0.45), under(0.8, 0.8), 0.2, true), materials.white);
            rig.add(
                canoe(under(0.8, 0.8), under(1.12, 0.2), 0.2, false),
                materials.white,
                flap.bone
            );
        }
    }

    for (const [from, to] of ailerons) {
        const sections = span(stations, from, to, side);
        const [start, end] = [sections[0], sections[sections.length - 1]].map((s) =>
            chordPoint(s, 0.765)
        );
        const aileron = movable(rig, start, end, side);
        rig.add(surface(sections, shape, 0.76, 1), materials.wing, aileron.bone);
        frame.ailerons.push(aileron);
    }

    const slatShape = { thickness: thickness * 1.09, camber: CAMBER, up: UP };
    for (const [from, to] of slats) {
        const sections = span(stations, from, to, side).map((s) => ({
            leadingEdge: s.leadingEdge.clone().add(new Vector3(0, 0, -0.025)),
            chord: s.chord,
        }));
        const [start, end] = [sections[0], sections[sections.length - 1]].map((s) =>
            chordPoint(s, 0.12)
        );
        const slat = movable(rig, start, end, side);
        rig.add(surface(sections, slatShape, 0, 0.12), materials.metal, slat.bone);
        frame.slats.push(slat);
    }

    const [inner, outer] = config.wing.spoilers;
    const width = (outer - inner) / config.wing.spoilerPanels;
    const edge = (x: number, fraction: number) => {
        const station = panelAt(stations, x, side);
        return chordPoint(station, fraction, upper(fraction, thickness) + 0.0025);
    };
    const hingeAt = 0.59;
    const spoiler = movable(rig, edge(inner, hingeAt), edge(outer, hingeAt), side);
    for (let i = 0; i < config.wing.spoilerPanels; i++) {
        const ring = (x: number) => [
            edge(x, hingeAt),
            edge(x, 0.715),
            edge(x, 0.715).add(new Vector3(0, -0.05, 0)),
            edge(x, hingeAt).add(new Vector3(0, -0.05, 0)),
            edge(x, hingeAt),
        ];
        const from = inner + i * width + 0.05;
        rig.add(loft([ring(from), ring(from + width - 0.1)]), materials.white, spoiler.bone);
    }
    frame.spoilers.push(spoiler);

    // Winglet: sections whose thickness direction follows the bend.
    const path = [stations[stations.length - 1], ...winglet];
    const rings = path.map(([x, y, z, chord], i) => {
        const before = path[Math.max(0, i - 1)];
        const after = path[Math.min(path.length - 1, i + 1)];
        const up = new Vector3(-side * (after[1] - before[1]), after[0] - before[0], 0).normalize();
        return Array.from({ length: 17 }, (_, k) => {
            const angle = (k / 16) * Math.PI * 2;
            const t = (1 - Math.cos(angle)) / 2;
            const half = Math.sin(angle) * (1 - 0.45 * t) * chord * thickness * 0.5;
            return new Vector3(side * x, y, z + t * chord).addScaledVector(up, half);
        });
    });
    rig.add(loft(rings), materials.white);
    return frame;
}

/** Spindle-shaped flap track fairing, one half of it. */
function canoe(from: Vector3, to: Vector3, radius: number, front: boolean): BufferGeometry {
    const rings = Array.from({ length: 6 }, (_, i) => {
        const t = i / 5;
        const size = radius * Math.max(0.08, Math.sin((front ? t : 1 - t) * (Math.PI / 2)));
        const centre = from.clone().lerp(to, t);
        return Array.from({ length: 9 }, (_, k) => {
            const angle = (k / 8) * Math.PI * 2;
            return centre
                .clone()
                .add(new Vector3(Math.sin(angle) * size * 0.75, Math.cos(angle) * size, 0));
        });
    });
    return loft(rings);
}

export function buildAirframe(
    rig: Rig,
    materials: Materials,
    config: AirlinerConfig,
    finUv: UvFunction
): Airframe {
    const [left, right] = [-1, 1].map((side) => buildWing(rig, materials, config, side));

    const { stations, thickness } = config.tailplane;
    const tailShape = { thickness, camber: 0, up: UP };
    const [rootX, tipX] = [stations[0][0], stations[stations.length - 1][0]];
    const middle = panelAt(stations, rootX, 1);
    const stabiliser = rig.bone(new Vector3(0, middle.leadingEdge.y, chordPoint(middle, 0.6).z));
    const elevators = [-1, 1].map((side) => {
        rig.add(
            surface(span(stations, 0.1, rootX, side), tailShape, 0, 1),
            materials.wing,
            stabiliser
        );
        const sections = span(stations, rootX, tipX, side);
        rig.add(surface(sections, tailShape, 0, 0.69), materials.wing, stabiliser);
        const [start, end] = [sections[0], sections[sections.length - 1]].map((s) =>
            chordPoint(s, 0.7)
        );
        const elevator = movable(rig, start, end, side, stabiliser);
        rig.add(surface(sections, tailShape, 0.695, 1), materials.wing, elevator.bone);
        return elevator;
    });

    const { root, tip, fillet } = config.fin;
    const finStation = ([y, z, chord]: [number, number, number]): SurfaceStation => ({
        leadingEdge: new Vector3(0, y, z),
        chord,
    });
    const fin = [finStation(root), finStation(tip)];
    const finShape = { thickness: 0.09, camber: 0, up: new Vector3(1, 0, 0) };
    rig.add(surface(fin, finShape, 0, 0.67, finUv), materials.fin);
    const [start, end] = fin.map((s) => chordPoint(s, 0.68));
    const rudderBone = rig.bone(start);
    const rudder = {
        bone: rudderBone,
        axis: end.clone().sub(start).normalize(),
        home: rudderBone.position.clone(),
        side: 1,
    };
    rig.add(surface(fin, finShape, 0.675, 1, finUv), materials.fin, rudderBone);
    // Dorsal fillet blending the leading edge into the crown.
    const [rootY, rootZ] = root;
    const sweep = (tip[1] - rootZ) / (tip[0] - rootY);
    const ring = (x: number) => [
        new Vector3(x * 0.3, rootY - 0.5, rootZ - fillet),
        new Vector3(x * 0.3, rootY + 0.05, rootZ - fillet),
        new Vector3(x, rootY + fillet * 0.36, rootZ + fillet * 0.36 * sweep + 0.1),
        new Vector3(x, rootY - 0.5, rootZ + 1.5),
        new Vector3(x * 0.3, rootY - 0.5, rootZ - fillet),
    ];
    rig.add(loft([ring(-0.16), ring(0.16)], finUv), materials.fin);

    return {
        flaps: [...left.flaps, ...right.flaps],
        ailerons: [...left.ailerons, ...right.ailerons],
        slats: [...left.slats, ...right.slats],
        spoilers: [...left.spoilers, ...right.spoilers],
        elevators,
        rudder,
        stabiliser,
    };
}
