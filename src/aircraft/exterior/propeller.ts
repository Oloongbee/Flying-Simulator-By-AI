// Two-blade propeller with spinner; blades cross-fade into a motion blur disc.
import { CircleGeometry, Group, LatheGeometry, Mesh, Vector2, Vector3 } from "three";
import type { AircraftState } from "../../core/types.ts";
import { loft, mergedMesh } from "./geometry.ts";
import type { Materials } from "./materials.ts";

const HUB = new Vector3(0, -0.1, -2.1);
const RADIUS = 0.965;

/** radius, chord, blade angle (degrees from the disc plane), thickness. */
const BLADE = [
    [0.1, 0.075, 50, 0.04],
    [0.25, 0.13, 40, 0.025],
    [0.45, 0.15, 30, 0.016],
    [0.7, 0.13, 21, 0.01],
    [0.87, 0.11, 17, 0.007],
    [0.93, 0.09, 16, 0.006],
    [0.965, 0.045, 15, 0.004],
];

function bladeRing([radius, chord, angle, thickness]: number[]): Vector3[] {
    const pitch = (angle * Math.PI) / 180;
    const along = new Vector3(Math.cos(pitch), 0, -Math.sin(pitch));
    const across = new Vector3(Math.sin(pitch), 0, Math.cos(pitch));
    return Array.from({ length: 11 }, (_, i) => {
        const turn = (i / 10) * Math.PI * 2;
        return new Vector3(0, radius, 0)
            .addScaledVector(along, (Math.cos(turn) * chord) / 2)
            .addScaledVector(across, (Math.sin(turn) * thickness) / 2);
    });
}

export interface Propeller {
    group: Group;
    update(state: AircraftState): void;
}

export function buildPropeller(materials: Materials): Propeller {
    const group = new Group();
    group.position.copy(HUB);
    const rotor = new Group();
    const blades = [0, Math.PI].map((turn) => {
        const main = loft(BLADE.slice(0, 5).map(bladeRing)).rotateZ(turn);
        const tip = loft(BLADE.slice(4).map(bladeRing)).rotateZ(turn);
        return { main, tip };
    });
    const bladeMesh = mergedMesh(
        blades.map((b) => b.main),
        materials.blade
    );
    const tipMesh = mergedMesh(
        blades.map((b) => b.tip),
        materials.bladeTip
    );

    // Spinner: lathe along -z, base just ahead of the cowling lip.
    const profile = [
        [0.001, -0.05],
        [0.165, -0.05],
        [0.163, 0.03],
        [0.146, 0.09],
        [0.12, 0.155],
        [0.075, 0.21],
        [0.035, 0.24],
        [0.001, 0.25],
    ].map(([r, y]) => new Vector2(r, y));
    const spinner = mergedMesh(
        [new LatheGeometry(profile, 32).rotateX(-Math.PI / 2)],
        materials.navy
    );
    rotor.add(bladeMesh, tipMesh, spinner);

    const disc = new Mesh(new CircleGeometry(RADIUS, 48), materials.disc);
    disc.position.z = 0.005;
    disc.renderOrder = 3;
    group.add(rotor, disc);

    return {
        group,
        update(state) {
            const rpm = state.engine.revolutionsPerMinute;
            const t = Math.min(1, Math.max(0, (rpm - 450) / 850));
            const blur = t * t * (3 - 2 * t);
            // Clockwise seen from the cockpit.
            rotor.rotation.z = -state.engine.propellerAngle;
            materials.blade.opacity = materials.bladeTip.opacity = 1 - 0.93 * blur;
            materials.blade.depthWrite = materials.bladeTip.depthWrite = blur < 0.3;
            bladeMesh.visible = tipMesh.visible = blur < 0.995;
            bladeMesh.castShadow = tipMesh.castShadow = blur < 0.6;
            disc.visible = blur > 0.01;
            materials.disc.opacity = blur;
            // Slow apparent drift of the streaks, as the eye sees a strobing disc.
            disc.rotation.z = -state.engine.propellerAngle * 0.031;
        },
    };
}
