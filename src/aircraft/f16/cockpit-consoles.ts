/** Side consoles: throttle and switches on the left, side stick and lights on the right. */
import type { ControlInputs, SwitchStates } from "../../core/types";
import { box, cylinder } from "../cockpit/geometry";
import { clamp, type Deck } from "../flightdeck/deck";
import { LAMP } from "../flightdeck/indicators";
import type { Surface } from "../flightdeck/surface";
import { FLOOR } from "./cockpit-shell";

const TOP = -0.52;
const X = 0.365;

function createConsole(deck: Deck, side: number): Surface {
    const { batch, materials } = deck;
    batch.add(box(0.19, TOP - FLOOR, 0.86, 0.012), materials.panel, [
        side * X,
        (TOP + FLOOR) / 2 - 0.004,
        -0.12,
    ]);
    return deck.surface({
        from: [TOP, 0.3],
        to: [TOP, -0.54],
        x: side * X,
        width: 0.19,
        color: "#33383e",
    });
}

function toggles(
    deck: Deck,
    surface: Surface,
    title: string,
    y: number,
    items: [keyof SwitchStates, string, string][]
): void {
    surface.paint.text(0, y + 0.047, title, 0.011);
    items.forEach(([name, text, label], i) => {
        const x = (i - (items.length - 1) / 2) * 0.048;
        surface.paint.text(x, y + 0.028, text, 0.0085);
        surface.paint.disc(x, y, 0.01, "#1b1d20");
        deck.indicators.toggle(surface, x, y, ({ controls }) => controls.switches[name]);
        deck.click(label, deck.hit([0.044, 0.05, 0.05], surface.triple(x, y, 0.02)), () => ({
            kind: "toggleSwitch",
            name,
        }));
    });
}

function createThrottle(deck: Deck): void {
    const { materials, batch } = deck;
    const [idle, full] = [-0.14, -0.34];
    batch.add(box(0.024, 0.006, 0.27, 0.002), materials.darkMetal, [-X + 0.03, TOP + 0.003, -0.24]);
    const throttle = deck.moving([-X + 0.03, TOP, idle], (parts) => {
        parts.add(box(0.014, 0.07, 0.03, 0.004), materials.darkMetal, [0, 0.035, 0]);
        parts.add(box(0.05, 0.045, 0.085, 0.02), materials.plastic, [0.004, 0.085, 0]);
        parts.add(box(0.02, 0.014, 0.03, 0.005), materials.white, [0.014, 0.108, 0.01]);
    });
    // Speed brake thumb switch, sliding on the grip.
    const brake = deck.moving(
        [0.033, 0.09, 0],
        (parts) => {
            parts.add(box(0.014, 0.02, 0.03, 0.005), materials.red);
        },
        throttle
    );
    deck.updaters.push(({ controls }: { controls: ControlInputs }) => {
        throttle.position.z = idle + (full - idle) * controls.throttle;
        brake.position.z = -0.016 + controls.speedBrake * 0.032;
    });
    deck.drag(
        "油门：向上拖动增大，推过 85% 打开加力",
        deck.hit([0.06, 0.08, 0.09], [-0.006, 0.075, 0], throttle),
        (amount, inputs) => ({ kind: "setThrottle", value: clamp(inputs.throttle + amount) }),
        (step, inputs) => ({ kind: "setThrottle", value: clamp(inputs.throttle + step * 0.05) })
    );
    deck.drag(
        "减速板开关：向下拖动打开，向上拖动收回",
        deck.hit([0.03, 0.04, 0.05], [0.012, 0, 0], brake),
        (amount, inputs) => ({ kind: "setSpeedBrake", value: clamp(inputs.speedBrake - amount) }),
        (step, inputs) => ({ kind: "setSpeedBrake", value: clamp(inputs.speedBrake - step * 0.5) })
    );
}

function createStart(deck: Deck, surface: Surface, y: number): void {
    const { materials, batch, indicators } = deck;
    surface.paint.text(-0.04, y + 0.038, "IGNITION", 0.009);
    surface.paint.text(0.042, y + 0.038, "JFS START", 0.009);
    surface.paint.text(-0.04, y - 0.036, "OFF  ON  START", 0.007);
    const at = surface.triple(-0.04, y, 0.012);
    batch.add(cylinder(0.022, 0.024, 0.008, 20), materials.metal, surface.triple(-0.04, y, 0.003));
    const knob = deck.moving(at, (parts) => {
        parts.add(cylinder(0.015, 0.018, 0.022, 16), materials.plastic);
        parts.add(box(0.004, 0.004, 0.018), materials.white, [0, 0.012, -0.008]);
    });
    const angles = { off: 1, right: 0.4, left: -0.1, both: -0.5, start: -1.1 };
    deck.updaters.push(({ controls }) => {
        knob.rotation.y = angles[controls.ignition];
    });
    deck.controls.push({
        label: "点火旋钮：左键向启动方向拧，右键往回拧",
        object: deck.hit([0.05, 0.05, 0.05], at),
        interaction: "click",
        onStep: (direction) => ({ kind: "stepIgnition", direction }),
    });
    const button = surface.triple(0.042, y, 0.01);
    batch.add(cylinder(0.015, 0.015, 0.018, 16), materials.red, button);
    indicators.lamp(surface, 0.042, y - 0.027, 0.024, 0.007, 0.001, ({ state }) =>
        state.engine.cranking ? LAMP.amber : state.engine.running ? LAMP.green : LAMP.off
    );
    deck.controls.push({
        label: "起动按钮：按住起动发动机",
        object: deck.hit([0.045, 0.045, 0.05], button),
        interaction: "hold",
        onHold: (active) => ({ kind: "holdStarter", active }),
    });
}

function createStick(deck: Deck): void {
    const { materials, batch } = deck;
    const [x, z] = [X - 0.035, -0.22];
    batch.add(cylinder(0.042, 0.055, 0.03, 20), materials.plastic, [x, TOP + 0.012, z]);
    // Wrist rest behind the stick.
    batch.add(box(0.08, 0.035, 0.15, 0.016), materials.seat, [x, TOP + 0.035, z + 0.15]);
    const stick = deck.moving([x, TOP + 0.03, z], (parts) => {
        parts.add(cylinder(0.012, 0.02, 0.06, 14), materials.darkMetal, [0, 0.03, 0]);
        parts.add(
            box(0.036, 0.11, 0.048, 0.017),
            materials.plastic,
            [0, 0.11, -0.006],
            [-0.16, 0, 0]
        );
        parts.add(box(0.046, 0.026, 0.056, 0.01), materials.plastic, [-0.004, 0.172, -0.017]);
        parts.add(cylinder(0.008, 0.008, 0.012, 10), materials.red, [-0.012, 0.19, -0.012]);
        parts.add(cylinder(0.007, 0.007, 0.01, 10), materials.white, [0.008, 0.189, -0.026]);
    });
    deck.updaters.push(({ controls }) => {
        stick.rotation.x = controls.elevator * 0.12;
        stick.rotation.z = -controls.aileron * 0.12;
    });
}

function createTrimWheel(deck: Deck, surface: Surface, y: number): void {
    const { materials } = deck;
    surface.paint.text(0, y + 0.048, "PITCH TRIM", 0.009);
    const wheel = deck.moving(surface.triple(0, y, -0.012), (parts) => {
        parts.add(cylinder(0.032, 0.032, 0.026, 28), materials.plastic, [0, 0, 0], [0, 0, 1.571]);
        for (let i = 0; i < 8; i++) {
            const angle = (i * Math.PI) / 4;
            parts.add(
                box(0.028, 0.003, 0.006),
                materials.white,
                [0, Math.cos(angle) * 0.032, Math.sin(angle) * 0.032],
                [angle, 0, 0]
            );
        }
    });
    deck.updaters.push(({ controls }) => {
        wheel.rotation.x = controls.elevatorTrim * 14;
    });
    deck.drag(
        "配平轮：向上拖动机头下俯，向下拖动机头上仰",
        deck.hit([0.05, 0.05, 0.08], [0, 0.015, 0], wheel),
        (amount) => ({ kind: "changeTrim", delta: -amount * 0.5 }),
        (step) => ({ kind: "changeTrim", delta: -step * 0.02 })
    );
}

export function createConsoles(deck: Deck): void {
    // Surface coordinates: +y runs forwards along the console.
    const left = createConsole(deck, -1);
    const right = createConsole(deck, 1);
    createThrottle(deck);
    createStart(deck, left, -0.11);
    toggles(deck, left, "ELEC", -0.215, [
        ["battery", "MAIN", "主电瓶开关"],
        ["alternator", "GEN", "发电机开关"],
        ["avionics", "AVION", "航空电子设备总开关"],
    ]);
    toggles(deck, left, "FUEL", -0.33, [["fuelPump", "BOOST", "燃油增压泵开关"]]);
    createTrimWheel(deck, left, 0.33);
    createStick(deck);
    toggles(deck, right, "EXT LIGHTS", -0.215, [
        ["beacon", "BCN", "红色防撞信标灯开关"],
        ["strobe", "STRB", "频闪灯开关"],
        ["navigationLights", "NAV", "航行灯开关"],
    ]);
    toggles(deck, right, "LDG LT", -0.33, [["landingLight", "ON", "着陆灯开关"]]);
}
