// Stick, pedals, air brake lever, trim lever, cable release and wheel brake.
import { Group, Mesh, MeshBasicMaterial, MeshStandardMaterial, SphereGeometry } from "three";
import type { CockpitControl, CockpitUpdate, ControlInputs } from "../../core/types";
import type { Updater } from "../cockpit/flight-instruments";
import { approach, clamp, type PanelContext } from "../cockpit/gauge";
import { box, cylinder, knob, mesh, StaticBatch, tube, type Triple } from "../cockpit/geometry";

const HIT_MATERIAL = new MeshBasicMaterial();
/** Grip positions of the air brake lever, closed and fully open. */
const BRAKE_CLOSED_Z = -1.78;
const BRAKE_TRAVEL = 0.26;
const TRIM_Z = -1.6;
const TRIM_TRAVEL = 0.08;

export interface Controls {
    controls: CockpitControl[];
    update: Updater;
}

export function createControls(context: PanelContext): Controls {
    const { group, materials } = context;
    const controls: CockpitControl[] = [];
    const paint = (color: number) => new MeshStandardMaterial({ color, roughness: 0.4 });
    const blue = paint(0x1459c7);
    const green = paint(0x17893b);
    const yellow = paint(0xf4c414);

    const assembly = (position: Triple, build: (batch: StaticBatch) => void): Group => {
        const part = new Group();
        part.position.set(...position);
        const batch = new StaticBatch();
        build(batch);
        batch.build(part);
        group.add(part);
        return part;
    };
    /** Invisible meshes are still found by the raycaster and cost no draw call. */
    const hitZone = (parent: Group, size: Triple, position: Triple = [0, 0, 0]): Mesh => {
        const zone = mesh(box(...size), HIT_MATERIAL, position);
        zone.visible = false;
        parent.add(zone);
        return zone;
    };

    const stick = assembly([0, -0.45, -1.66], (batch) => {
        batch.add(
            tube(
                [
                    [0, 0, 0],
                    [0, 0.17, -0.01],
                    [0, 0.3, 0.03],
                ],
                0.013
            ),
            materials.metal
        );
        batch.add(
            cylinder(0.022, 0.02, 0.1, 14),
            materials.plastic,
            [0, 0.35, 0.045],
            [0.25, 0, 0]
        );
        batch.add(new SphereGeometry(0.023, 14, 10), materials.plastic, [0, 0.4, 0.057]);
        batch.add(knob(0.007, 0.01), materials.red, [0, 0.405, 0.08]);
    });
    // Wheel brake lever in front of the grip.
    const wheelBrake = assembly([0, 0.34, 0.015], (batch) => {
        batch.add(box(0.012, 0.085, 0.009, 0.003), materials.metal, [0, -0.01, -0.012]);
    });
    stick.add(wheelBrake);

    const pedals = [-1, 1].map((side) =>
        assembly([side * 0.15, -0.38, -2.08], (batch) => {
            batch.add(box(0.07, 0.1, 0.016, 0.006), materials.darkMetal, [0, 0, 0], [-0.3, 0, 0]);
            batch.add(
                tube(
                    [
                        [0, -0.02, 0],
                        [0, -0.09, -0.05],
                    ],
                    0.008,
                    4
                ),
                materials.metal
            );
        })
    );

    // Guide rail and lever for the air brakes on the left wall.
    context.batch.add(box(0.012, 0.012, 0.36), materials.darkMetal, [-0.315, -0.03, -1.65]);
    const brakeLever = assembly([-0.29, 0.015, BRAKE_CLOSED_Z], (batch) => {
        batch.add(box(0.03, 0.012, 0.016), materials.metal, [-0.012, -0.04, 0]);
        batch.add(cylinder(0.007, 0.007, 0.055, 10), materials.metal, [0, -0.022, 0]);
        batch.add(cylinder(0.02, 0.02, 0.075, 16), blue, [0.012, 0.012, 0], [0, 0, 1.35]);
    });
    context.batch.add(box(0.01, 0.01, 0.2), materials.darkMetal, [-0.3, -0.12, TRIM_Z]);
    const trimLever = assembly([-0.28, -0.1, TRIM_Z], (batch) => {
        batch.add(box(0.03, 0.008, 0.012), materials.metal, [-0.012, -0.015, 0]);
        batch.add(new SphereGeometry(0.018, 14, 10), green);
    });
    // Cable release: the yellow T handle at the lower left of the panel.
    const release = assembly([-0.175, -0.045, -1.965], (batch) => {
        batch.add(knob(0.005, 0.07), materials.metal, [0, 0, -0.03]);
        batch.add(cylinder(0.01, 0.01, 0.045, 14), yellow, [0, 0, 0.012], [0, 0, Math.PI / 2]);
    });
    context.batch.add(knob(0.014, 0.012), materials.bezel, [-0.175, -0.045, -2.0]);
    let pulled = 0;
    let releaseHeld = false;

    let inputs: ControlInputs | null = null;
    controls.push({
        label: "减速板手柄（蓝色）：向后拉打开",
        object: hitZone(brakeLever, [0.11, 0.07, 0.07]),
        interaction: "drag",
        onDrag: (amount) =>
            inputs
                ? { kind: "setSpeedBrake", value: clamp(inputs.speedBrake - amount, 0, 1) }
                : null,
    });
    controls.push({
        label: "配平手柄（绿色）：上下拖动，向下拖动抬头",
        object: hitZone(trimLever, [0.07, 0.06, 0.06]),
        interaction: "drag",
        onDrag: (amount) => ({ kind: "changeTrim", delta: -amount }),
    });
    controls.push({
        label: "黄色脱钩手柄：地面点击开始绞盘牵引，空中点击脱钩",
        object: hitZone(release, [0.08, 0.05, 0.05]),
        interaction: "hold",
        onHold: (active) => {
            releaseHeld = active;
            return active ? { kind: "releaseCable" } : null;
        },
    });

    return {
        controls,
        update({ state, controls: current, delta }: CockpitUpdate) {
            inputs = current;
            stick.rotation.set(current.elevator * 0.2, 0, -current.aileron * 0.22);
            wheelBrake.rotation.x = -0.35 * Math.max(current.brakeLeft, current.brakeRight);
            pedals.forEach((pedal, i) => {
                const side = i === 0 ? -1 : 1;
                pedal.position.z = -2.08 - side * current.rudder * 0.05;
            });
            brakeLever.position.z = BRAKE_CLOSED_Z + BRAKE_TRAVEL * state.spoilerPosition;
            trimLever.position.z = TRIM_Z + current.elevatorTrim * TRIM_TRAVEL;
            pulled = approach(pulled, releaseHeld ? 1 : 0, delta, 0.06);
            release.position.z = -1.965 + pulled * 0.045;
        },
    };
}
