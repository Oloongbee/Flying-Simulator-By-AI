/** Airframe seen from inside: window frames, walls, floor, ceiling, rear wall and wipers. */
import { BufferAttribute, BufferGeometry, Mesh, Quaternion, Vector3 } from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { box, mesh, Triple, tube } from "../cockpit/geometry";
import type { Deck } from "./deck";

export interface ShellSpec {
    /** Lower and upper window edge of the right half from the centre aft: [x, y, z]. */
    sill: Triple[];
    top: Triple[];
    /** How many of the leading segments are glazed; the rest is solid wall. */
    windows: number;
    /** Width of the window frames. */
    frame: number;
    floor: number;
    roof: number;
    /** Station of the rear wall. */
    aft: number;
    /** Leaves the doorway open; the caller hangs a door that moves. */
    doorway?: boolean;
}

/** Cockpit door opening: half width, and height above the floor. */
export const DOORWAY = { half: 0.34, height: 1.78 };

export function panelQuad(a: Triple, b: Triple, c: Triple, d: Triple): BufferGeometry {
    const geometry = new BufferGeometry();
    const corners = [a, b, c, a, c, d].flat();
    geometry.setAttribute("position", new BufferAttribute(new Float32Array(corners), 3));
    const uv = [0, 0, 1, 0, 1, 1, 0, 0, 1, 1, 0, 1];
    geometry.setAttribute("uv", new BufferAttribute(new Float32Array(uv), 2));
    geometry.computeVertexNormals();
    return geometry;
}

/** Rounded bar from one point to another. */
export function beam(from: Triple, to: Triple, width: number, depth = width): BufferGeometry {
    const start = new Vector3(...from);
    const direction = new Vector3(...to).sub(start);
    const length = direction.length();
    const geometry = box(width, length + width * 0.6, depth, Math.min(width, depth) * 0.35);
    const turn = new Quaternion().setFromUnitVectors(new Vector3(0, 1, 0), direction.normalize());
    geometry.applyQuaternion(turn);
    geometry.translate(...start.addScaledVector(direction, length / 2).toArray());
    return geometry;
}

const mirror = ([x, y, z]: Triple, side: number): Triple => [x * side, y, z];

export function createShell(deck: Deck, spec: ShellSpec): void {
    const { batch, materials } = deck;
    const { sill, top, floor, roof, frame, aft } = spec;
    const glass: BufferGeometry[] = [];
    const low = sill.map(([x, , z]): Triple => [x * 0.93, floor, z]);
    const upper = top.map(([x, , z]): Triple => [x * 0.66, roof - 0.03, z + 0.09]);
    const ridge = top.map(([, , z]): Triple => [0, roof, z + 0.12]);
    upper[upper.length - 1][2] = ridge[ridge.length - 1][2] = aft;
    for (const side of [-1, 1]) {
        const at = (points: Triple[], index: number) => mirror(points[index], side);
        for (let i = 0; i + 1 < sill.length; i++) {
            const glazed = i < spec.windows;
            const window = panelQuad(at(sill, i), at(sill, i + 1), at(top, i + 1), at(top, i));
            if (glazed) glass.push(window);
            else batch.add(window, materials.wall);
            batch.add(
                panelQuad(at(low, i), at(low, i + 1), at(sill, i + 1), at(sill, i)),
                materials.wall
            );
            batch.add(
                panelQuad(at(top, i), at(top, i + 1), at(upper, i + 1), at(upper, i)),
                materials.ceiling
            );
            batch.add(
                panelQuad(at(upper, i), at(upper, i + 1), at(ridge, i + 1), at(ridge, i)),
                materials.ceiling
            );
            batch.add(beam(at(sill, i), at(sill, i + 1), frame, frame * 0.9), materials.panel);
            batch.add(beam(at(top, i), at(top, i + 1), frame * 1.1, frame * 0.9), materials.panel);
            // Black seal just inside the frame.
            if (glazed) {
                const inset = (point: Triple, dy: number): Triple => [
                    point[0] - side * 0.004,
                    point[1] + dy,
                    point[2] + 0.004,
                ];
                const seals: [Triple, Triple][] = [
                    [inset(at(sill, i), frame * 0.5), inset(at(sill, i + 1), frame * 0.5)],
                    [inset(at(top, i), -frame * 0.55), inset(at(top, i + 1), -frame * 0.55)],
                ];
                for (const [from, to] of seals) {
                    batch.add(beam(from, to, 0.012), materials.bezel);
                }
            }
        }
        for (let i = side < 0 ? 0 : 1; i <= spec.windows; i++) {
            const width = i === 0 ? frame * 0.8 : frame;
            batch.add(beam(at(sill, i), at(top, i), width, frame * 1.2), materials.panel);
        }
        // Grab handle and air outlet on the post beside each pilot.
        const post = at(top, 1);
        batch.add(
            tube(
                [
                    [post[0] - side * 0.03, post[1] - 0.04, post[2] + 0.05],
                    [post[0] - side * 0.07, post[1] - 0.02, post[2] + 0.13],
                    [post[0] - side * 0.03, post[1] - 0.02, post[2] + 0.22],
                ],
                0.011,
                12
            ),
            materials.darkMetal
        );
        // Wiper parked along the foot of the windshield, outside the glass.
        const [x0, y0, z0] = at(sill, 0);
        const [x1, y1, z1] = at(sill, 1);
        const along = (part: number, lift: number): Triple => [
            x0 + (x1 - x0) * part,
            y0 + (y1 - y0) * part + lift,
            z0 + (z1 - z0) * part - 0.035,
        ];
        batch.add(beam(along(0.12, 0.05), along(0.6, 0.055), 0.012), materials.bezel);
        batch.add(beam(along(0.6, 0.05), along(0.85, -0.02), 0.014), materials.bezel);
        const last = sill.length - 1;
        const edge = side * (sill[last][0] + 0.05);
        const inner = spec.doorway ? side * DOORWAY.half : 0;
        batch.add(
            panelQuad(
                [edge, floor, aft],
                [inner, floor, aft],
                [inner, roof, aft],
                [edge, roof, aft]
            ),
            materials.wall
        );
        if (spec.doorway) {
            const lintel = floor + DOORWAY.height;
            batch.add(
                panelQuad(
                    [inner, lintel, aft],
                    [0, lintel, aft],
                    [0, roof, aft],
                    [inner, roof, aft]
                ),
                materials.wall
            );
        }
    }
    for (let i = 0; i + 1 < low.length; i++) {
        const quad = panelQuad(
            mirror(low[i], -1),
            mirror(low[i], 1),
            mirror(low[i + 1], 1),
            mirror(low[i + 1], -1)
        );
        batch.add(quad, materials.carpet);
    }
    // Cockpit door, coat hook rail and fire extinguisher on the rear wall.
    const door = aft - 0.012;
    if (!spec.doorway) {
        batch.add(box(0.66, 1.75, 0.02, 0.008), materials.panel, [0, floor + 0.9, door]);
        batch.add(box(0.03, 0.1, 0.04, 0.01), materials.metal, [0.25, floor + 0.95, door - 0.02]);
    }
    batch.add(box(0.12, 0.4, 0.1, 0.045), materials.red, [-0.75, floor + 0.35, aft - 0.07]);
    // Circuit breaker panel.
    batch.add(box(0.5, 0.35, 0.03, 0.008), materials.plastic, [0.72, -0.25, door]);
    for (let i = 0; i < 66; i++) {
        const x = 0.52 + (i % 11) * 0.04;
        const y = -0.38 + Math.floor(i / 11) * 0.052;
        batch.add(box(0.016, 0.016, 0.02), materials.darkMetal, [x, y, door - 0.02]);
    }
    const pane: Mesh = mesh(mergeGeometries(glass), materials.glass);
    pane.renderOrder = 1;
    deck.group.add(pane);
}
