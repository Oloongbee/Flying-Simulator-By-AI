/** Yokes, pedals, engine knobs, flap lever, trim wheel, key, switches and their hit zones. */
import { Group, Mesh, MeshBasicMaterial, TorusGeometry } from "three";
import type { CockpitAction, CockpitControl, ControlInputs, SwitchStates } from "../../core/types";
import type { Updater } from "./flight-instruments";
import { clamp, PanelContext } from "./gauge";
import { box, cylinder, knob, mesh, StaticBatch, Triple, tube } from "./geometry";
import * as at from "./layout";

const HIT_MATERIAL = new MeshBasicMaterial();

interface Registry {
    context: PanelContext;
    controls: CockpitControl[];
    updaters: Updater[];
    /** Latest control positions, used to turn relative drags into absolute actions. */
    latest: { inputs: ControlInputs | null };
}

function hitZone(registry: Registry, size: Triple, position: Triple): Mesh {
    const zone = mesh(box(...size), HIT_MATERIAL, position);
    // Invisible meshes are still found by the raycaster and cost no draw call.
    zone.visible = false;
    registry.context.group.add(zone);
    return zone;
}

/** A moving assembly: its parts are merged so each one costs only a few draw calls. */
function assembly(
    registry: Registry,
    position: Triple,
    build: (batch: StaticBatch) => void
): Group {
    const group = new Group();
    group.position.set(...position);
    const batch = new StaticBatch();
    build(batch);
    batch.build(group);
    registry.context.group.add(group);
    return group;
}

function createYokes(registry: Registry): void {
    const { materials } = registry.context;
    const yokes = [-0.27, 0.27].map((x) => {
        const shaft = assembly(registry, [x, -0.11, -0.66], (batch) => {
            batch.add(knob(0.011, 0.3), materials.metal, [0, 0, -0.14]);
        });
        const wheel = assembly(registry, [x, -0.11, -0.66], (batch) => {
            for (const side of [-1, 1]) {
                batch.add(
                    tube(
                        [
                            [side * 0.03, -0.012, 0],
                            [side * 0.1, -0.022, 0],
                            [side * 0.128, 0.008, 0],
                            [side * 0.13, 0.055, -0.004],
                            [side * 0.105, 0.078, -0.012],
                        ],
                        0.013
                    ),
                    materials.plastic
                );
                batch.add(cylinder(0.017, 0.017, 0.062, 12), materials.leather, [
                    side * 0.129,
                    0.028,
                    -0.001,
                ]);
                batch.add(knob(0.006, 0.008, 10), materials.red, [side * 0.106, 0.084, -0.006]);
            }
            batch.add(box(0.09, 0.055, 0.034, 0.013), materials.plastic, [0, -0.012, 0]);
            batch.add(box(0.046, 0.022, 0.004, 0.002), materials.metal, [0, -0.01, 0.018]);
        });
        return { shaft, wheel };
    });
    // Collars where the shafts leave the panel.
    for (const x of [-0.27, 0.27]) {
        registry.context.batch.add(knob(0.02, 0.012), materials.darkMetal, [x, -0.11, -0.795]);
    }
    registry.updaters.push(({ controls }) => {
        for (const { shaft, wheel } of yokes) {
            const z = -0.66 + controls.elevator * 0.065;
            shaft.position.z = wheel.position.z = z;
            wheel.rotation.z = -controls.aileron * 1.15;
        }
    });
}

function createPedals(registry: Registry): void {
    const { materials } = registry.context;
    const pedals = [-0.38, -0.17, 0.17, 0.38].map((x, index) => {
        const pedal = assembly(registry, [x, -0.45, -0.9], (batch) => {
            batch.add(box(0.085, 0.13, 0.022, 0.008), materials.darkMetal);
            for (let rib = -2; rib <= 2; rib++) {
                batch.add(box(0.07, 0.007, 0.006), materials.plastic, [0, rib * 0.022, 0.013]);
            }
            batch.add(box(0.016, 0.16, 0.016), materials.metal, [0, -0.11, -0.012]);
        });
        return { pedal, side: index % 2 ? 1 : -1 };
    });
    registry.updaters.push(({ controls }) => {
        for (const { pedal, side } of pedals) {
            pedal.position.z = -0.9 - side * controls.rudder * 0.06;
            const brake = side < 0 ? controls.brakeLeft : controls.brakeRight;
            pedal.rotation.x = -0.25 - brake * 0.3;
        }
    });
}

function createEngineKnobs(registry: Registry): void {
    const { materials, batch } = registry.context;
    const kinds = [
        {
            x: -0.012,
            material: materials.plastic,
            label: "油门：上下拖动（推入加大）",
            key: "throttle",
        },
        {
            x: 0.066,
            material: materials.red,
            label: "混合比：上下拖动（推入变浓，拉出变稀）",
            key: "mixture",
        },
    ] as const;
    for (const { x, material, label, key } of kinds) {
        const y = -0.19;
        const assemblyGroup = assembly(registry, [x, y, -0.76], (parts) => {
            parts.add(knob(0.0048, 0.12, 10), materials.metal, [0, 0, -0.06]);
            parts.add(knob(0.02, 0.016, 28), material, [0, 0, 0.004]);
            parts.add(new TorusGeometry(0.018, 0.004, 8, 28), material, [0, 0, 0.011]);
            parts.add(knob(0.006, 0.006, 12), materials.metal, [0, 0, 0.016]);
        });
        batch.add(knob(0.013, 0.018), materials.metal, [x, y, -0.792]);
        const zone = hitZone(registry, [0.06, 0.07, 0.1], [x, y, -0.745]);
        const set = (value: number): CockpitAction => ({
            kind: key === "throttle" ? "setThrottle" : "setMixture",
            value: clamp(value, 0, 1),
        });
        const current = () => registry.latest.inputs?.[key] ?? 0;
        registry.controls.push({
            label,
            object: zone,
            interaction: "drag",
            onStep: (direction) => set(current() + direction * 0.05),
            onDrag: (amount) => set(current() + amount),
        });
        registry.updaters.push(({ controls }) => {
            assemblyGroup.position.z = -0.768 + (1 - controls[key]) * 0.058;
            zone.position.z = assemblyGroup.position.z + 0.01;
        });
    }
}

function createFlapLever(registry: Registry): void {
    const { materials, batch } = registry.context;
    const x = 0.19;
    const detent = (flaps: number) => -0.115 - flaps * 0.003;
    batch.add(box(0.012, 0.11, 0.004), materials.bezel, [x, -0.16, -0.798]);
    for (const flaps of [0, 10, 20, 30]) {
        batch.add(box(0.012, 0.0022, 0.004), materials.white, [x - 0.012, detent(flaps), -0.797]);
    }
    const lever = assembly(registry, [x, detent(0), -0.8], (parts) => {
        parts.add(box(0.007, 0.007, 0.05), materials.metal, [0, 0, 0.025]);
        parts.add(box(0.04, 0.014, 0.018, 0.005), materials.white, [0.008, 0, 0.055]);
    });
    let pending = 0;
    registry.controls.push({
        label: "襟翼手柄：向下拖动放襟翼，向上拖动收襟翼",
        object: hitZone(registry, [0.085, 0.13, 0.08], [x, -0.16, -0.76]),
        interaction: "drag",
        onStep: (direction) => ({ kind: "stepFlaps", direction }),
        onDrag: (amount) => {
            pending += amount;
            if (Math.abs(pending) < 0.15) return null;
            const direction = pending < 0 ? 1 : -1;
            pending = 0;
            return { kind: "stepFlaps", direction };
        },
    });
    let shown = detent(0);
    registry.updaters.push(({ controls, delta }) => {
        shown += (detent(controls.flapLever) - shown) * Math.min(1, delta * 12);
        lever.position.y = shown;
    });
}

function createPedestalControls(registry: Registry): void {
    const { materials, batch } = registry.context;
    const wheel = assembly(registry, [0.0, -0.34, -0.74], (parts) => {
        parts.add(
            cylinder(0.062, 0.062, 0.022, 36),
            materials.plastic,
            [0, 0, 0],
            [0, 0, Math.PI / 2]
        );
        for (let index = 0; index < 24; index++) {
            const angle = (index / 24) * Math.PI * 2;
            parts.add(
                box(0.024, 0.006, 0.007),
                materials.darkMetal,
                [0, Math.cos(angle) * 0.062, Math.sin(angle) * 0.062],
                [angle, 0, 0]
            );
        }
        parts.add(box(0.025, 0.012, 0.012), materials.white, [0, 0.062, 0]);
    });
    batch.add(box(0.018, 0.12, 0.06, 0.006), materials.vinylDark, [-0.028, -0.37, -0.745]);
    batch.add(box(0.018, 0.12, 0.06, 0.006), materials.vinylDark, [0.028, -0.37, -0.745]);
    registry.controls.push({
        label: "升降舵配平轮：向下拖动使机头上仰，向上拖动使机头下俯",
        object: hitZone(registry, [0.09, 0.15, 0.13], [0, -0.33, -0.73]),
        interaction: "drag",
        onStep: (direction) => ({ kind: "changeTrim", delta: direction * 0.02 }),
        onDrag: (amount) => ({ kind: "changeTrim", delta: -amount * 0.5 }),
    });
    registry.updaters.push(({ controls }) => {
        wheel.rotation.x = controls.elevatorTrim * 4;
    });
    // Fuel selector on the floor, set to BOTH.
    batch.add(cylinder(0.055, 0.06, 0.012, 32), materials.metal, [0.01, -0.53, -0.45]);
    batch.add(box(0.022, 0.02, 0.09, 0.008), materials.red, [0.01, -0.515, -0.463]);
    batch.add(cylinder(0.014, 0.014, 0.022, 16), materials.darkMetal, [0.01, -0.516, -0.45]);
}

function createPanelSwitches(registry: Registry): void {
    const { materials, batch } = registry.context;
    const switches: [keyof SwitchStates, number, string][] = [
        ["alternator", -0.419, "交流发电机开关"],
        ["battery", -0.392, "主电池开关"],
        ["fuelPump", -0.357, "电动燃油泵开关"],
        ["beacon", -0.326, "红色防撞信标灯开关"],
        ["landingLight", -0.295, "着陆灯开关"],
        ["navigationLights", -0.264, "航行灯开关"],
        ["strobe", -0.233, "频闪灯开关"],
        ["avionics", -0.19, "航空电子设备总开关"],
    ];
    const y = -0.147;
    for (const [name, x, label] of switches) {
        const red = name === "battery" || name === "alternator";
        batch.add(box(0.024, 0.038, 0.006, 0.002), materials.bezel, [x, y, -0.799]);
        const rocker = assembly(registry, [x, y, -0.792], (parts) => {
            parts.add(box(0.018, 0.031, 0.01, 0.003), red ? materials.red : materials.white);
        });
        registry.controls.push({
            label,
            object: hitZone(registry, [0.028, 0.05, 0.04], [x, y, -0.78]),
            interaction: "click",
            onStep: () => ({ kind: "toggleSwitch", name }),
        });
        registry.updaters.push(({ controls }) => {
            rocker.rotation.x = controls.switches[name] ? 0.3 : -0.3;
        });
    }
}

function createKeyAndBrake(registry: Registry): void {
    const { materials, batch } = registry.context;
    const [x, y] = [-0.46, -0.14];
    batch.add(knob(0.015, 0.008), materials.metal, [x, y, -0.797]);
    const key = assembly(registry, [x, y, -0.788], (parts) => {
        parts.add(knob(0.008, 0.012), materials.darkMetal);
        parts.add(box(0.005, 0.026, 0.02, 0.002), materials.metal, [0, 0, 0.012]);
    });
    registry.controls.push({
        label: "点火钥匙（磁电机）：左键向启动方向拧，右键往回拧",
        object: hitZone(registry, [0.045, 0.05, 0.05], [x - 0.006, y, -0.775]),
        interaction: "click",
        onStep: (direction) => ({ kind: "stepIgnition", direction }),
    });
    registry.controls.push({
        label: "启动机：按住启动发动机",
        object: hitZone(registry, [0.022, 0.024, 0.03], [-0.437, -0.127, -0.785]),
        interaction: "hold",
        onHold: (active) => ({ kind: "holdStarter", active }),
    });
    const angles = { off: -60, right: -30, left: 0, both: 30, start: 60 };
    registry.updaters.push(({ controls }) => {
        key.rotation.z = (-angles[controls.ignition] * Math.PI) / 180;
    });

    const brakeX = -0.43;
    const brake = assembly(registry, [brakeX, -0.225, -0.78], (parts) => {
        parts.add(knob(0.005, 0.07, 10), materials.metal, [0, 0, -0.03]);
        parts.add(box(0.07, 0.018, 0.018, 0.007), materials.plastic, [0, 0, 0.012]);
    });
    batch.add(knob(0.011, 0.016), materials.metal, [brakeX, -0.225, -0.793]);
    registry.controls.push({
        label: "停机刹车手柄：点击拉起或松开",
        object: hitZone(registry, [0.085, 0.045, 0.08], [brakeX, -0.225, -0.76]),
        interaction: "click",
        onStep: () => ({ kind: "toggleParkingBrake" }),
    });
    registry.updaters.push(({ controls }) => {
        brake.position.z = controls.parkingBrake ? -0.745 : -0.78;
    });
}

function createInstrumentKnobs(registry: Registry): void {
    const { materials, batch } = registry.context;
    const offset = at.DIAL_RADIUS * 0.98;
    const knobs: [number, number, string, (direction: 1 | -1) => CockpitAction][] = [
        [
            at.COLUMN_RIGHT - offset,
            at.ROW_TOP - offset,
            "气压基准旋钮（高度表拨正值）",
            (direction) => ({ kind: "changeAltimeterSetting", delta: direction * 0.01 }),
        ],
        [
            at.COLUMN_CENTER + offset,
            at.ROW_BOTTOM - offset,
            "航向游标旋钮",
            (direction) => ({ kind: "changeHeadingBug", delta: direction * 2 }),
        ],
        [
            at.COLUMN_NAVIGATION - offset,
            at.ROW_TOP - offset,
            "航道选择旋钮",
            (direction) => ({ kind: "changeCourse", delta: direction * 2 }),
        ],
    ];
    for (const [x, y, label, action] of knobs) {
        batch.add(knob(0.0085, 0.014, 14), materials.plastic, [x, y, -0.786]);
        batch.add(box(0.0016, 0.007, 0.002), materials.white, [x, y + 0.003, -0.778]);
        registry.controls.push({
            label: `${label}：左键增大，右键减小`,
            object: hitZone(registry, [0.028, 0.028, 0.03], [x, y, -0.78]),
            interaction: "click",
            onStep: action,
        });
    }
}

export function createControls(context: PanelContext): {
    controls: CockpitControl[];
    update: Updater;
} {
    const registry: Registry = { context, controls: [], updaters: [], latest: { inputs: null } };
    createYokes(registry);
    createPedals(registry);
    createEngineKnobs(registry);
    createFlapLever(registry);
    createPedestalControls(registry);
    createPanelSwitches(registry);
    createKeyAndBrake(registry);
    createInstrumentKnobs(registry);
    return {
        controls: registry.controls,
        update: (update) => {
            registry.latest.inputs = update.controls;
            for (const updater of registry.updaters) updater(update);
        },
    };
}
