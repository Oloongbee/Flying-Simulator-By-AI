// Yokes, pedals, power quadrant, flap and gear levers, trim wheel and overhead switches.
import { Euler, InstancedMesh, Matrix4, MeshStandardMaterial, Quaternion, Vector3 } from "three";
import type { CockpitAction, SwitchStates } from "../../core/types.ts";
import { box, cylinder, knob, tube, type Triple } from "../cockpit/geometry.ts";
import { assembly, hitZone, PANEL_Z, plate, quad, type Deck } from "./deck-context.ts";

const clamp = (value: number, low = 0, high = 1) => Math.min(high, Math.max(low, value));

/** Height of the sloping pedestal top at a given z. */
const pedestalTop = (z: number) => -0.1 - (z - PANEL_Z) * 0.14;

function createYokes(deck: Deck): void {
    const { materials, batch } = deck;
    const home = -3.77;
    const yokes = [-0.3, 0.3].map((x) => {
        const shaft = assembly(deck, [x, -0.045, home], (parts) => {
            parts.add(knob(0.014, 0.3), materials.metal, [0, 0, -0.14]);
        });
        const wheel = assembly(deck, [x, -0.045, home], (parts) => {
            for (const side of [-1, 1]) {
                parts.add(
                    tube(
                        [
                            [side * 0.03, -0.012, 0],
                            [side * 0.095, -0.022, 0],
                            [side * 0.125, 0.008, 0],
                            [side * 0.128, 0.06, -0.004],
                            [side * 0.105, 0.088, -0.012],
                        ],
                        0.013
                    ),
                    materials.plastic
                );
                parts.add(cylinder(0.018, 0.018, 0.064, 12), materials.leather, [
                    side * 0.127,
                    0.032,
                    -0.001,
                ]);
                parts.add(knob(0.006, 0.008, 10), materials.red, [side * 0.106, 0.092, -0.008]);
            }
            parts.add(box(0.09, 0.055, 0.034, 0.013), materials.plastic, [0, -0.012, 0]);
            parts.add(box(0.05, 0.026, 0.004, 0.002), materials.metal, [0, -0.01, 0.018]);
        });
        batch.add(knob(0.024, 0.014), materials.darkMetal, [x, -0.045, PANEL_Z]);
        return { shaft, wheel };
    });
    deck.updaters.push(({ controls }) => {
        for (const { shaft, wheel } of yokes) {
            shaft.position.z = wheel.position.z = home + controls.elevator * 0.07;
            wheel.rotation.z = -controls.aileron * 1.15;
        }
    });
}

function createPedals(deck: Deck): void {
    const { materials } = deck;
    const feet = [-1, 1].map((foot) => {
        const group = assembly(deck, [0, -0.43, -4.14], (parts) => {
            for (const seat of [-0.3, 0.3]) {
                const x = seat + foot * 0.11;
                parts.add(box(0.09, 0.14, 0.022, 0.008), materials.darkMetal, [x, 0, 0]);
                for (let rib = -2; rib <= 2; rib++) {
                    parts.add(box(0.074, 0.008, 0.006), materials.metal, [x, rib * 0.024, 0.013]);
                }
                parts.add(box(0.018, 0.14, 0.018), materials.darkMetal, [x, -0.11, -0.012]);
            }
        });
        return { group, foot };
    });
    deck.updaters.push(({ controls }) => {
        for (const { group, foot } of feet)
            group.position.z = -4.14 - foot * controls.rudder * 0.06;
    });
}

interface LeverPair {
    xs: [number, number];
    handle: MeshStandardMaterial;
    z: number;
    width: number;
}

function leverPair(deck: Deck, { xs, handle, z, width }: LeverPair) {
    const { materials } = deck;
    return assembly(deck, [0, pedestalTop(z) - 0.03, z], (parts) => {
        for (const x of xs) {
            parts.add(box(0.008, 0.16, 0.014), materials.metal, [x, 0.08, 0]);
            parts.add(box(width, 0.032, 0.036, 0.01), handle, [x, 0.168, 0]);
        }
    });
}

function createQuadrant(deck: Deck): void {
    const { materials, batch } = deck;
    const shell = materials.plastic;
    const [front, back] = [PANEL_Z, -3.3];
    const [left, right] = [-0.125, 0.125];
    batch.add(
        quad(
            [left, pedestalTop(front), front],
            [right, pedestalTop(front), front],
            [right, pedestalTop(back), back],
            [left, pedestalTop(back), back]
        ),
        materials.paint
    );
    for (const x of [left, right]) {
        batch.add(
            box(0.012, 0.42, back - front),
            shell,
            [x, pedestalTop((front + back) / 2) - 0.215, (front + back) / 2],
            [0.139, 0, 0]
        );
    }
    batch.add(box(0.25, 0.42, 0.012), shell, [0, pedestalTop(back) - 0.215, back]);

    const blue = new MeshStandardMaterial({ color: 0x1d3f8f, roughness: 0.45 });
    const power = leverPair(deck, {
        xs: [-0.084, -0.05],
        handle: materials.bezel,
        z: -3.74,
        width: 0.03,
    });
    const propeller = leverPair(deck, {
        xs: [-0.012, 0.022],
        handle: blue,
        z: -3.74,
        width: 0.024,
    });
    const condition = leverPair(deck, {
        xs: [0.058, 0.09],
        handle: materials.red,
        z: -3.74,
        width: 0.022,
    });
    propeller.rotation.x = -0.4;
    for (const x of [-0.084, -0.05, -0.012, 0.022, 0.058, 0.09]) {
        const z = -3.74;
        batch.add(
            box(0.011, 0.002, 0.15),
            materials.bezel,
            [x, pedestalTop(z) + 0.001, z],
            [0.139, 0, 0]
        );
    }
    const labels = plate(deck, 0.21, 0.028, "#202326", (stencil) => {
        stencil.text(-0.067, 0, "POWER", 0.011);
        stencil.text(0.005, 0, "PROP", 0.011);
        stencil.text(0.074, 0, "CONDITION", 0.008);
    });
    labels.position.set(0, pedestalTop(-3.62) + 0.002, -3.62);
    labels.rotation.x = -Math.PI / 2 + 0.139;

    const throttle = hitZone(deck, [0.08, 0.14, 0.2], [-0.067, 0.02, -3.74]);
    const mixture = hitZone(deck, [0.07, 0.14, 0.2], [0.074, 0.02, -3.74]);
    deck.controls.push(
        {
            label: "功率杆：上下拖动（慢车以下为反推）",
            object: throttle,
            interaction: "drag",
            onDrag: (amount): CockpitAction | null => {
                const inputs = deck.latest?.controls;
                if (!inputs) return null;
                const reversing = inputs.reverseThrust > 0;
                if (reversing || (inputs.throttle <= 0 && amount < 0)) {
                    const value = clamp(inputs.reverseThrust - amount * 2);
                    return { kind: "setReverseThrust", value };
                }
                return { kind: "setThrottle", value: clamp(inputs.throttle + amount) };
            },
        },
        {
            label: "状态杆：上下拖动（拉到底停车）",
            object: mixture,
            interaction: "drag",
            onDrag: (amount) => {
                const inputs = deck.latest?.controls;
                if (!inputs) return null;
                return { kind: "setMixture", value: clamp(inputs.mixture + amount) };
            },
        }
    );
    deck.updaters.push(({ controls }) => {
        power.rotation.x = 0.45 - controls.throttle * 0.9 + controls.reverseThrust * 0.28;
        condition.rotation.x = 0.45 - controls.mixture * 0.85;
    });
}

function createFlapAndTrim(deck: Deck): void {
    const { materials, batch } = deck;
    const flapZ = -3.44;
    const flap = assembly(deck, [0.07, pedestalTop(flapZ) - 0.02, flapZ], (parts) => {
        parts.add(box(0.008, 0.09, 0.012), materials.metal, [0, 0.045, 0]);
        parts.add(box(0.06, 0.016, 0.034, 0.007), materials.white, [0, 0.095, 0]);
    });
    const marks = plate(deck, 0.055, 0.12, "#202326", (stencil) => {
        stencil.text(0, 0.046, "UP", 0.012);
        stencil.text(0, 0, "APPR", 0.012);
        stencil.text(0, -0.046, "DOWN", 0.012);
    });
    marks.position.set(0.005, pedestalTop(flapZ) + 0.002, flapZ);
    marks.rotation.x = -Math.PI / 2 + 0.139;
    deck.controls.push({
        label: "襟翼手柄：左键放下一档，右键收起一档",
        object: hitZone(deck, [0.09, 0.14, 0.12], [0.07, pedestalTop(flapZ) + 0.05, flapZ]),
        interaction: "click",
        onStep: (direction) => ({ kind: "stepFlaps", direction }),
    });

    const trimZ = -3.55;
    const trim = assembly(deck, [-0.142, pedestalTop(trimZ) - 0.035, trimZ], (parts) => {
        parts.add(cylinder(0.078, 0.078, 0.022, 28).rotateZ(Math.PI / 2), materials.plastic);
        for (let i = 0; i < 12; i++) {
            const angle = (i / 12) * Math.PI * 2;
            const position: Triple = [0, Math.cos(angle) * 0.078, Math.sin(angle) * 0.078];
            const material = i ? materials.darkMetal : materials.white;
            parts.add(box(0.024, 0.008, 0.008), material, position, [angle, 0, 0]);
        }
    });
    batch.add(box(0.006, 0.02, 0.19), materials.bezel, [-0.158, pedestalTop(trimZ) - 0.11, trimZ]);
    deck.controls.push({
        label: "俯仰配平轮：左键抬头，右键低头",
        object: hitZone(deck, [0.06, 0.17, 0.17], [-0.15, pedestalTop(trimZ), trimZ]),
        interaction: "click",
        onStep: (direction) => ({ kind: "changeTrim", delta: direction * 0.02 }),
    });
    deck.updaters.push(({ spec, controls }) => {
        const index = spec.flapDetents.findIndex((detent) => detent.degrees === controls.flapLever);
        flap.rotation.x = -0.5 + Math.max(0, index) * 0.5;
        trim.rotation.x = controls.elevatorTrim * 5;
    });
}

function createGearAndBrake(deck: Deck): void {
    const { materials } = deck;
    const pivot: Triple = [-0.135, -0.028, PANEL_Z];
    const red = new MeshStandardMaterial({ color: 0xe9e6dc, emissive: 0xff1a10 });
    const lever = assembly(deck, pivot, (parts) => {
        parts.add(knob(0.006, 0.075, 10), materials.metal, [0, 0, 0.037]);
        parts.add(cylinder(0.022, 0.022, 0.016, 20).rotateZ(Math.PI / 2), red, [0, 0, 0.085]);
    });
    deck.controls.push({
        label: "起落架手柄：收起或放下",
        object: hitZone(deck, [0.06, 0.11, 0.12], [pivot[0], pivot[1], PANEL_Z + 0.06]),
        interaction: "click",
        onStep: () => ({ kind: "toggleGear" }),
    });

    const brake = assembly(deck, [-0.45, -0.035, PANEL_Z], (parts) => {
        parts.add(knob(0.005, 0.04, 10), materials.metal, [0, 0, 0.018]);
        parts.add(box(0.055, 0.02, 0.018, 0.007), materials.red, [0, 0, 0.044]);
    });
    deck.controls.push({
        label: "停留刹车：点击切换",
        object: hitZone(deck, [0.08, 0.05, 0.08], [-0.45, -0.035, PANEL_Z + 0.04]),
        interaction: "click",
        onStep: () => ({ kind: "toggleParkingBrake" }),
    });
    deck.updaters.push(({ state, controls }) => {
        lever.rotation.x = controls.gearDown ? 0.4 : -0.4;
        const moving = state.gearPosition > 0.01 && state.gearPosition < 0.99;
        red.emissiveIntensity = moving ? 1.4 : 0;
        brake.position.z = PANEL_Z + (controls.parkingBrake ? 0.018 : 0);
    });
}

const SWITCHES: [keyof SwitchStates, string, string][] = [
    ["battery", "BATT", "电瓶开关"],
    ["alternator", "GEN", "发电机开关"],
    ["avionics", "AVIONICS", "航电总开关"],
    ["fuelPump", "AUX PUMP", "辅助燃油泵开关"],
    ["beacon", "BEACON", "防撞灯开关"],
    ["strobe", "STROBE", "频闪灯开关"],
    ["navigationLights", "NAV", "航行灯开关"],
    ["landingLight", "LANDING", "着陆灯开关"],
];

/** Toggle switches as one instanced mesh: eight overhead switches and the two starters. */
function createSwitches(deck: Deck): void {
    const { materials } = deck;
    // The overhead strip slopes up towards the back, just below the roof lining.
    const tilt = Math.PI / 2 + 0.2;
    const overhead = plate(deck, 0.46, 0.14, "#3a3e42", (stencil) => {
        SWITCHES.forEach(([, name], i) => {
            const x = -0.1575 + (i % 4) * 0.105;
            const y = i < 4 ? 0.032 : -0.032;
            stencil.text(x, y + 0.025, name, 0.012);
            stencil.frame(x, y, 0.095, 0.062);
        });
    });
    overhead.position.set(-0.06, 0.815, -3.46);
    overhead.rotation.x = tilt;
    overhead.updateMatrix();
    // Faces the floor, so it keeps a little glow of its own by day.
    (overhead.material as MeshStandardMaterial).userData.glow = 0.3;
    // Housing that carries the strip up to the roof.
    deck.batch.add(
        box(0.47, 0.15, 0.11, 0.015),
        materials.plastic,
        [-0.06, 0.872, -3.448],
        [tilt, 0, 0]
    );

    const homes: Matrix4[] = SWITCHES.map(([name, , label], i) => {
        const local = new Vector3(-0.1575 + (i % 4) * 0.105, i < 4 ? 0.026 : -0.038, 0.004);
        const position = local.applyMatrix4(overhead.matrix);
        deck.controls.push({
            label,
            object: hitZone(deck, [0.08, 0.04, 0.055], position.toArray()),
            interaction: "click",
            onStep: () => ({ kind: "toggleSwitch", name }),
        });
        return new Matrix4().compose(position, overhead.quaternion, new Vector3(1, 1, 1));
    });
    for (const x of [-0.565, -0.515]) {
        const position: Triple = [x, -0.022, PANEL_Z + 0.002];
        homes.push(new Matrix4().makeTranslation(...position));
        deck.controls.push({
            label: "起动开关：按住起动发动机",
            object: hitZone(deck, [0.045, 0.06, 0.05], position),
            interaction: "hold",
            onHold: (active) => ({ kind: "holdStarter", active }),
        });
    }
    const toggle = cylinder(0.007, 0.0045, 0.032, 10).rotateX(Math.PI / 2);
    toggle.translate(0, 0, 0.016);
    const mesh = new InstancedMesh(toggle, materials.metal, homes.length);
    deck.group.add(mesh);

    const matrix = new Matrix4();
    const tip = new Quaternion();
    const flip = new Matrix4();
    const angle = new Euler();
    deck.updaters.push(({ state, controls }) => {
        for (let i = 0; i < homes.length; i++) {
            const on =
                i < SWITCHES.length
                    ? controls.switches[SWITCHES[i][0]]
                    : (state.engines[i - SWITCHES.length]?.cranking ?? false);
            flip.makeRotationFromQuaternion(tip.setFromEuler(angle.set(on ? -0.5 : 0.5, 0, 0)));
            mesh.setMatrixAt(i, matrix.multiplyMatrices(homes[i], flip));
        }
        mesh.instanceMatrix.needsUpdate = true;
    });
}

export function buildControls(deck: Deck): void {
    createYokes(deck);
    createPedals(deck);
    createQuadrant(deck);
    createFlapAndTrim(deck);
    createGearAndBrake(deck);
    createSwitches(deck);
}
