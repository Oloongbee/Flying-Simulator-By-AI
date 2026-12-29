/** Fixed structure: forebody, centre body, intake, strakes, fairings, ventral fins. */
import { CircleGeometry, CylinderGeometry, Vector3 } from "three";
import { loft, rod } from "../exterior/geometry";
import type { Rig } from "../airliner/rig";
import { DARK_GREY, GREY, LIGHT, type Materials } from "./paint";
import { blade, body, type Station } from "./shapes";

const RADOME: Station[] = [
    [-8.5, 0.015, 0.035, 0.005, 0.02, 2, 2],
    [-8.1, 0.13, 0.15, -0.11, 0.02, 2, 2],
    [-7.5, 0.25, 0.27, -0.23, 0.02, 2, 2],
    [-6.8, 0.36, 0.37, -0.32, 0.02, 2, 2],
];

const FOREBODY: Station[] = [
    [-6.8, 0.36, 0.37, -0.32, 0.02, 2, 2],
    [-5.9, 0.47, 0.46, -0.4, 0.02, 1.9, 2.1],
    [-5.0, 0.54, 0.52, -0.46, 0.03, 1.9, 2.3],
    [-4.0, 0.6, 0.55, -0.52, 0.05, 2, 2.5],
    [-3.0, 0.66, 0.57, -0.56, 0.06, 1.8, 2.5],
    [-2.2, 0.72, 0.66, -0.6, 0.05, 1.7, 2.5],
];

const CENTRE: Station[] = [
    [-2.2, 0.72, 0.66, -0.6, 0.05, 1.7, 2.5],
    [-1.4, 0.95, 0.82, -0.66, 0.02, 1.4, 2.5],
    [-0.3, 1.18, 0.8, -0.7, 0.0, 1.3, 2.6],
    [1.2, 1.22, 0.74, -0.72, 0.0, 1.3, 2.6],
    [2.6, 1.14, 0.7, -0.68, 0.0, 1.4, 2.4],
    [3.8, 0.9, 0.66, -0.62, 0.0, 1.8, 2.2],
    [4.8, 0.66, 0.62, -0.6, 0.0, 2, 2],
    [5.38, 0.57, 0.57, -0.57, 0.0, 2, 2],
];

/** Chin intake and its duct below the forebody. */
const INTAKE: Station[] = [
    [-3.55, 0.56, -0.55, -1.12, -0.82, 2.4, 2.1],
    [-2.6, 0.6, -0.35, -1.14, -0.72, 2.6, 2.3],
    [-1.2, 0.66, -0.2, -1.08, -0.6, 2.8, 2.6],
    [0.6, 0.72, -0.1, -0.96, -0.5, 3, 2.8],
    [2.4, 0.7, -0.05, -0.8, -0.4, 2.6, 2.6],
    [3.8, 0.5, 0.0, -0.64, -0.3, 2.2, 2.2],
];

/** Strake: z, outer half width. Flat on the wing plane, its root buried in the body. */
const STRAKE = [
    [-4.9, 0.53],
    [-4.0, 0.7],
    [-3.0, 0.88],
    [-2.2, 1.04],
    [-1.6, 1.3],
    [-1.0, 1.75],
    [-0.4, 1.3],
];

function strake(side: number) {
    const rings = STRAKE.map(([z, outer]) => {
        const inner = 0.45;
        return [
            [inner, 0.02],
            [(inner + outer) / 2, 0.09],
            [outer, 0.02],
            [(inner + outer) / 2, -0.03],
            [inner, 0.02],
        ].map(([x, y]) => new Vector3(side * x, y, z));
    });
    return loft(rings);
}

export function buildAirframe(rig: Rig, materials: Materials): void {
    const { paint, dark, metal } = materials;
    const nose = { layer: "nose" as const, colour: GREY };
    rig.add(body(RADOME), paint, undefined, { layer: "nose", colour: DARK_GREY });
    rig.add(body(FOREBODY), paint, undefined, nose);
    rig.add(body(CENTRE), paint, undefined, { colour: GREY });
    rig.add(body(INTAKE), paint, undefined, { colour: LIGHT });
    // Probe at the very tip and the two small sensor vanes.
    rig.add(rod(new Vector3(0, 0.02, -8.9), new Vector3(0, 0.02, -8.4), 0.008, 6, 0.022), metal);
    // Intake mouth, its lip and the splitter plate under the forebody.
    const mouth = body(
        [
            [-3.57, 0.49, -0.6, -1.07, -0.84, 2.4, 2.1],
            [-3.56, 0.49, -0.6, -1.07, -0.84, 2.4, 2.1],
        ],
        1
    );
    rig.add(mouth, dark);
    rig.add(
        loft(
            [-0.55, -0.515].map((y) =>
                [
                    [-0.5, -3.75],
                    [0.5, -3.75],
                    [0.56, -2.9],
                    [-0.56, -2.9],
                    [-0.5, -3.75],
                ].map(([x, z]) => new Vector3(x, y, z))
            )
        ),
        paint,
        undefined,
        { colour: DARK_GREY }
    );
    for (const side of [-1, 1]) {
        rig.add(strake(side), paint, undefined, { colour: GREY });
        // Ventral fin, canted outwards.
        const fin = blade(
            [
                [side * 0.5, -0.55, 2.7, 1.5],
                [side * 0.78, -1.12, 3.4, 0.85],
            ],
            0.025,
            0,
            1,
            new Vector3(side, 0.45, 0).normalize()
        );
        rig.add(fin, paint, undefined, { colour: LIGHT });
        // Booms that carry the speed brakes and stabilators beside the nozzle.
        rig.add(
            body(
                [
                    [2.8, 0.3, 0.14, -0.16, 0, 2, 2],
                    [4.4, 0.27, 0.11, -0.13, 0, 2, 2],
                    [5.3, 0.19, 0.06, -0.08, 0, 2, 2],
                ],
                2
            ).translate(side * 0.82, -0.02, 0),
            paint,
            undefined,
            { colour: GREY }
        );
    }
    // Dorsal base fairing under the fin, running to the tail end.
    rig.add(
        body([
            [1.4, 0.05, 0.76, 0.5, 0.6, 2, 2],
            [2.8, 0.2, 0.95, 0.4, 0.62, 2.2, 2],
            [4.6, 0.19, 0.97, 0.4, 0.68, 2.2, 2],
            [5.6, 0.14, 0.92, 0.55, 0.72, 2, 2],
            [6.1, 0.05, 0.84, 0.66, 0.75, 2, 2],
        ]),
        paint,
        undefined,
        { colour: GREY }
    );
    // Dark engine face inside the petals, over the end cap of the body.
    const duct = new CylinderGeometry(0.5, 0.46, 0.35, 24, 1, true);
    rig.add(duct.rotateX(Math.PI / 2).translate(0, 0, 5.5), dark);
    rig.add(new CircleGeometry(0.5, 24).translate(0, 0, 5.39), dark);
}
