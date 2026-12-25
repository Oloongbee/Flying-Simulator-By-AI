// Turbofan nacelles with pylons, spinning fans and translating reverser cowls.
import {
    BufferGeometry,
    CircleGeometry,
    ConeGeometry,
    LatheGeometry,
    Vector2,
    Vector3,
} from "three";
import type { Bone } from "three";
import { loft } from "../exterior/geometry.ts";
import type { Materials } from "./materials.ts";
import type { Rig } from "./rig.ts";
import { panelAt } from "./wings.ts";
import type { AirlinerConfig } from "./types.ts";

export interface Engine {
    fan: Bone;
    cowl: Bone;
    cowlHome: number;
    travel: number;
    /** Index into state.engines, numbered from the left. */
    index: number;
}

const BLADES = 24;

export function buildEngines(rig: Rig, materials: Materials, config: AirlinerConfig): Engine[] {
    const { centres, radius, length } = config.engines;
    const placed = [...centres.map((c) => new Vector3(-c.x, c.y, c.z)), ...centres].sort(
        (a, b) => a.x - b.x
    );

    return placed.map((centre, index) => {
        const front = centre.z - length / 2;
        /** Surface of revolution: points are [radius fraction, length fraction]. */
        const lathe = (points: [number, number][]) =>
            new LatheGeometry(
                points.map(([r, z]) => new Vector2(r * radius, z * length)).reverse(),
                28
            )
                .rotateX(Math.PI / 2)
                .translate(centre.x, centre.y, front);

        // Profiles are listed aft to front on outer faces, front to aft on duct walls.
        rig.add(
            lathe([
                [1, 0.34],
                [0.99, 0.2],
                [0.95, 0.09],
                [0.92, 0.055],
            ]),
            materials.white
        );
        rig.add(
            lathe([
                [0.92, 0.055],
                [0.87, 0.012],
                [0.83, 0],
                [0.79, 0.012],
                [0.77, 0.05],
            ]),
            materials.metal
        );
        rig.add(
            lathe([
                [0.77, 0.05],
                [0.76, 0.1],
                [0.78, 0.2],
            ]),
            materials.parts,
            undefined,
            {
                colour: 0x50545a,
            }
        );
        rig.add(
            lathe([
                [0.78, 0.2],
                [0.76, 0.5],
                [0.66, 0.66],
            ]),
            materials.parts,
            undefined,
            {
                colour: 0x1d1f22,
            }
        );
        // Cascade ring, uncovered when the cowl slides aft.
        for (let slot = 0; slot < 4; slot++) {
            const at = 0.5 + slot * 0.045;
            rig.add(
                lathe([
                    [0.9, at + 0.045],
                    [0.9, at],
                ]),
                materials.parts,
                undefined,
                {
                    colour: slot % 2 ? 0x17181a : 0x45484c,
                }
            );
        }
        rig.add(
            lathe([
                [1, 0.5],
                [1, 0.34],
            ]),
            materials.white
        );
        const cowl = rig.bone(new Vector3(centre.x, centre.y, front + 0.5 * length));
        rig.add(
            lathe([
                [0.82, 0.74],
                [0.9, 0.66],
                [1, 0.5],
            ]),
            materials.white,
            cowl
        );
        rig.add(
            lathe([
                [0.93, 0.5],
                [0.79, 0.74],
                [0.82, 0.74],
            ]),
            materials.parts,
            cowl,
            {
                colour: 0x35383c,
            }
        );
        // Core cowl, nozzle and exhaust plug.
        rig.add(
            lathe([
                [0.45, 0.9],
                [0.6, 0.76],
                [0.66, 0.62],
            ]),
            materials.metal
        );
        rig.add(
            lathe([
                [0, 1.06],
                [0.17, 0.95],
                [0.3, 0.86],
            ]),
            materials.parts,
            undefined,
            {
                colour: 0x6c655c,
            }
        );
        rig.add(
            lathe([
                [0.3, 0.86],
                [0.43, 0.9],
                [0.45, 0.9],
            ]),
            materials.parts,
            undefined,
            {
                colour: 0x2b2826,
            }
        );

        const fanZ = front + 0.16 * length;
        const fan = rig.bone(new Vector3(centre.x, centre.y, fanZ));
        const spinner = new ConeGeometry(radius * 0.25, radius * 0.45, 14)
            .rotateX(-Math.PI / 2)
            .translate(centre.x, centre.y, fanZ - radius * 0.2);
        rig.add(spinner, materials.parts, fan, { colour: 0x9aa0a6 });
        // A comma painted on the spinner makes the rotation readable at idle.
        const mark = new CircleGeometry(radius * 0.05, 8)
            .rotateY(Math.PI)
            .translate(centre.x, centre.y + radius * 0.12, fanZ - radius * 0.3);
        rig.add(mark, materials.parts, fan, { colour: 0xffffff });
        for (let blade = 0; blade < BLADES; blade++) {
            rig.add(
                fanBlade(radius)
                    .rotateZ((blade / BLADES) * Math.PI * 2)
                    .translate(centre.x, centre.y, fanZ),
                materials.parts,
                fan,
                {
                    colour: blade % 2 ? 0x8b9198 : 0x767c83,
                }
            );
        }
        const disc = new CircleGeometry(radius * 0.76, 28).translate(
            centre.x,
            centre.y,
            fanZ - 0.14
        );
        rig.add(disc, materials.blur, fan);
        const backing = new CircleGeometry(radius * 0.77, 28)
            .rotateY(Math.PI)
            .translate(centre.x, centre.y, fanZ + 0.2);
        rig.add(backing, materials.parts, undefined, { colour: 0x0d0e10 });

        buildPylon(rig, materials, config, centre);
        return { fan, cowl, cowlHome: cowl.position.z, travel: length * 0.14, index };
    });
}

/** Twisted blade from hub to tip, both faces. */
function fanBlade(radius: number): BufferGeometry {
    const ring = (r: number, chord: number, twist: number) => {
        const x = (Math.cos(twist) * chord * radius) / 2;
        const z = (Math.sin(twist) * chord * radius) / 2;
        const y = r * radius;
        return [
            new Vector3(-x, y, -z),
            new Vector3(0, y, -0.012),
            new Vector3(x, y, z),
            new Vector3(0, y, 0.012),
            new Vector3(-x, y, -z),
        ];
    };
    return loft([ring(0.22, 0.12, 0.35), ring(0.5, 0.17, 0.7), ring(0.755, 0.2, 0.95)]);
}

function buildPylon(rig: Rig, materials: Materials, config: AirlinerConfig, centre: Vector3) {
    const { radius, length } = config.engines;
    const side = Math.sign(centre.x);
    const wing = panelAt(config.wing.stations, Math.abs(centre.x), side);
    const { y, z } = wing.leadingEdge;
    const profile: [number, number][] = [
        [centre.z - length * 0.3, centre.y + radius * 0.93],
        [z + 0.05, y + 0.02],
        [z + wing.chord * 0.42, y - wing.chord * 0.04],
        [centre.z + length * 0.42, centre.y + radius * 0.5],
        [centre.z + length * 0.1, centre.y + radius * 0.6],
    ];
    const ring = (x: number) =>
        [...profile, profile[0]].map(([pz, py]) => new Vector3(centre.x + x, py, pz));
    rig.add(loft([ring(-radius * 0.1), ring(radius * 0.1)]), materials.white);
}
