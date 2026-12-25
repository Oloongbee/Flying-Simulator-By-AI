// PT6 nacelles with exhaust stacks and four-blade propellers that blur into a disc.
import {
    BufferGeometry,
    CircleGeometry,
    Group,
    LatheGeometry,
    Mesh,
    Vector2,
    Vector3,
} from "three";
import type { AircraftState } from "../../core/types.ts";
import { tube } from "../cockpit/geometry.ts";
import { loft, rod } from "../exterior/geometry.ts";
import {
    createPropellerMaterials,
    GOLD,
    GREEN,
    GREY,
    merge,
    tint,
    WHITE,
    type Materials,
} from "./paint.ts";

export const ENGINE_X = 2.6;
const HUB_Z = -2.5;
const RADIUS = 1.335;

/** z, half width, bottom, top. */
const NACELLE = [
    [-2.4, 0.26, -0.27, 0.25],
    [-2.25, 0.34, -0.4, 0.31],
    [-1.8, 0.42, -0.52, 0.36],
    [-0.9, 0.43, -0.58, 0.37],
    [0.1, 0.4, -0.6, 0.32],
    [0.8, 0.31, -0.56, 0.18],
    [1.45, 0.16, -0.42, -0.02],
    [1.8, 0.015, -0.27, -0.22],
];

function ring(x: number, [z, half, bottom, top]: number[], grow = 0): Vector3[] {
    return Array.from({ length: 21 }, (_, i) => {
        const angle = (i / 20) * Math.PI * 2;
        return new Vector3(
            x + Math.cos(angle) * (half + grow),
            (top + bottom) / 2 + Math.sin(angle) * ((top - bottom) / 2 + grow),
            z
        );
    });
}

/** radius, chord, blade angle from the disc plane (degrees), thickness. */
const BLADE = [
    [0.15, 0.09, 55, 0.05],
    [0.35, 0.19, 45, 0.03],
    [0.7, 0.21, 32, 0.018],
    [1.05, 0.18, 24, 0.012],
    [1.22, 0.15, 21, 0.009],
    [1.3, 0.11, 20, 0.007],
    [1.335, 0.05, 19, 0.005],
];

function bladeRing([radius, chord, angle, thickness]: number[]): Vector3[] {
    const pitch = (angle * Math.PI) / 180;
    const along = new Vector3(Math.cos(pitch), 0, -Math.sin(pitch));
    const across = new Vector3(Math.sin(pitch), 0, Math.cos(pitch));
    return Array.from({ length: 9 }, (_, i) => {
        const turn = (i / 8) * Math.PI * 2;
        return new Vector3(0, radius, 0)
            .addScaledVector(along, (Math.cos(turn) * chord) / 2)
            .addScaledVector(across, (Math.sin(turn) * thickness) / 2);
    });
}

function propeller() {
    const materials = createPropellerMaterials();
    const blades: BufferGeometry[] = [];
    for (let i = 0; i < 4; i++) {
        const turn = (i * Math.PI) / 2;
        blades.push(
            tint(loft(BLADE.slice(0, 5).map(bladeRing)).rotateZ(turn), 0x26282b),
            tint(loft(BLADE.slice(4).map(bladeRing)).rotateZ(turn), GOLD)
        );
    }
    const rotor = new Mesh(merge(blades), materials.blade);
    const disc = new Mesh(new CircleGeometry(RADIUS, 48), materials.disc);
    disc.position.z = 0.01;
    disc.renderOrder = 3;
    return { materials, rotor, disc };
}

export function buildEngines(materials: Materials) {
    const painted: BufferGeometry[] = [];
    const dark: BufferGeometry[] = [];
    const metal: BufferGeometry[] = [];
    const group = new Group();
    const spinner = [
        [0.001, 0],
        [0.2, 0],
        [0.19, 0.08],
        [0.15, 0.2],
        [0.09, 0.31],
        [0.001, 0.37],
    ].map(([r, y]) => new Vector2(r, y));

    const propellers = [-1, 1].map((side) => {
        const x = side * ENGINE_X;
        painted.push(
            tint(loft(NACELLE.slice(0, 3).map((row) => ring(x, row))), WHITE),
            tint(loft(NACELLE.slice(2).map((row) => ring(x, row))), WHITE),
            tint(
                loft([ring(x, [-1.75, 0.42, -0.2, -0.04]), ring(x, [0.6, 0.35, -0.3, -0.14])]),
                GREEN
            )
        );
        // Chin air intake.
        const lip = [-2.3, -2.08].map((z) => ring(x, [z, 0.2, -0.52, -0.36]));
        painted.push(tint(loft(lip), GREY));
        dark.push(loft([ring(x, [-2.31, 0.16, -0.5, -0.38]), ring(x, [-2.29, 0.16, -0.5, -0.38])]));
        for (const flank of [-1, 1]) {
            const out = (offset: number) => x + flank * offset;
            metal.push(
                tube(
                    [
                        [out(0.3), 0.04, -1.95],
                        [out(0.47), 0.1, -1.85],
                        [out(0.52), 0.12, -1.55],
                        [out(0.54), 0.12, -1.3],
                    ],
                    0.085,
                    10
                )
            );
            dark.push(
                rod(
                    new Vector3(out(0.54), 0.12, -1.32),
                    new Vector3(out(0.541), 0.12, -1.296),
                    0.074,
                    10
                )
            );
        }
        metal.push(new LatheGeometry(spinner, 24).rotateX(-Math.PI / 2).translate(x, 0, -2.4));

        const unit = propeller();
        unit.rotor.position.set(x, 0, HUB_Z);
        unit.disc.position.set(x, 0, HUB_Z);
        unit.rotor.castShadow = true;
        group.add(unit.rotor, unit.disc);
        return unit;
    });

    for (const [parts, material] of [
        [painted, materials.paint],
        [dark, materials.dark],
        [metal, materials.metal],
    ] as const) {
        const mesh = new Mesh(merge(parts), material);
        mesh.castShadow = mesh.receiveShadow = true;
        group.add(mesh);
    }

    return {
        group,
        bladeMaterials: propellers.map((unit) => unit.materials.blade),
        update(state: AircraftState) {
            for (let i = 0; i < propellers.length; i++) {
                const { materials: own, rotor, disc } = propellers[i];
                const engine = state.engines[i] ?? state.engine;
                const t = Math.min(1, Math.max(0, (engine.revolutionsPerMinute - 300) / 700));
                const blur = t * t * (3 - 2 * t);
                rotor.rotation.z = -engine.propellerAngle;
                own.blade.opacity = 1 - 0.93 * blur;
                own.blade.depthWrite = blur < 0.3;
                rotor.visible = blur < 0.995;
                rotor.castShadow = blur < 0.6;
                disc.visible = blur > 0.01;
                own.disc.opacity = blur * 0.85;
                disc.rotation.z = -engine.propellerAngle * 0.031;
            }
        },
    };
}
