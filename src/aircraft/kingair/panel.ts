// Pro Line 21 style instrument panel: screens, glareshield autopilot panel, knobs and lamps.
import { Color, InstancedMesh, Matrix4, Mesh, MeshBasicMaterial, PlaneGeometry } from "three";
import type { CockpitAction, CockpitUpdate } from "../../core/types.ts";
import type { CockpitOptions } from "../cockpit-options.ts";
import { box, knob, type Triple } from "../cockpit/geometry.ts";
import { colorTexture, createCanvas } from "../cockpit/textures.ts";
import {
    createEngineDisplay,
    createNavigationDisplay,
    createPrimaryFlightDisplay,
    createStandbyDisplay,
    type CockpitDisplay,
} from "../displays/index.ts";
import { hitZone, PANEL_Z, plate, type Deck } from "./deck-context.ts";

const SCREEN_Y = 0.17;
const AUTOPILOT_Z = -3.958;

function screen(deck: Deck, display: CockpitDisplay, x: number, y: number, fit: [number, number]) {
    const material = new MeshBasicMaterial({ map: display.texture, toneMapped: false });
    const width = Math.min(fit[0], fit[1] * display.aspect);
    const height = width / display.aspect;
    const mesh = new Mesh(new PlaneGeometry(width, height), material);
    mesh.position.set(x, y, PANEL_Z + 0.006);
    deck.group.add(mesh);
    deck.updaters.push(({ lighting }) => material.color.setScalar(1 - 0.35 * lighting.nightFactor));
}

function createScreens(deck: Deck, options: CockpitOptions): void {
    const { batch, materials } = deck;
    const display: Parameters<typeof createPrimaryFlightDisplay>[0] = {
        style: "proline",
        mapCanvas: options.mapCanvas,
        mapExtent: options.mapExtent,
    };
    const primary = createPrimaryFlightDisplay(display);
    const navigation = createNavigationDisplay(display);
    const engine = createEngineDisplay(display);
    const standby = createStandbyDisplay(display);
    // Three large screens; the wide middle one shows engine data beside the map.
    for (const [x, width] of [
        [-0.3, 0.228],
        [0.035, 0.428],
        [0.37, 0.228],
    ]) {
        batch.add(box(width, 0.276, 0.008, 0.012), materials.bezel, [x, SCREEN_Y, PANEL_Z]);
        // Line select keys down both sides of each bezel.
        for (let row = 0; row < 5; row++) {
            for (const side of [-1, 1]) {
                const keyX = x + side * (width / 2 - 0.007);
                const position: Triple = [keyX, 0.08 + row * 0.045, PANEL_Z + 0.006];
                batch.add(box(0.008, 0.018, 0.005, 0.002), materials.darkMetal, position);
            }
        }
    }
    screen(deck, primary, -0.3, SCREEN_Y, [0.2, 0.256]);
    screen(deck, engine, -0.066, SCREEN_Y, [0.198, 0.256]);
    screen(deck, navigation, 0.136, SCREEN_Y, [0.198, 0.256]);
    // The copilot sees the same flight data, so the texture is shared.
    screen(deck, primary, 0.37, SCREEN_Y, [0.2, 0.256]);
    batch.add(box(0.086, 0.086, 0.008, 0.008), materials.bezel, [0.005, -0.028, PANEL_Z]);
    screen(deck, standby, 0.005, -0.028, [0.074, 0.074]);
    deck.updaters.push((update) => {
        primary.update(update);
        navigation.update(update);
        engine.update(update);
        standby.update(update);
    });
}

interface PanelKnob {
    x: number;
    label: string;
    step: (direction: 1 | -1) => CockpitAction;
}

function createAutopilotPanel(deck: Deck): void {
    const { batch, materials } = deck;
    const knobs: PanelKnob[] = [
        {
            x: -0.3,
            label: "航道旋钮：左键或右键增减 1°",
            step: (direction) => ({ kind: "changeCourse", delta: direction }),
        },
        {
            x: -0.215,
            label: "航向旋钮：左键或右键增减 1°",
            step: (direction) => ({
                kind: "autoflight",
                command: { kind: "changeHeading", delta: direction },
            }),
        },
        {
            x: 0.09,
            label: "空速旋钮：左键或右键增减 1 节",
            step: (direction) => ({
                kind: "autoflight",
                command: { kind: "changeSpeed", delta: direction },
            }),
        },
        {
            x: 0.175,
            label: "升降速度轮：左键或右键增减 100 英尺每分钟",
            step: (direction) => ({
                kind: "autoflight",
                command: { kind: "changeVerticalSpeed", delta: direction * 100 },
            }),
        },
        {
            x: 0.26,
            label: "高度旋钮：左键或右键增减 100 英尺",
            step: (direction) => ({
                kind: "autoflight",
                command: { kind: "changeAltitude", delta: direction * 100 },
            }),
        },
    ];
    const buttons = [
        { x: -0.11, label: "自动驾驶接通或断开", command: "toggleAutopilot" },
        { x: -0.05, label: "自动油门接通或断开", command: "toggleAutothrottle" },
        { x: 0.01, label: "进近预位：自动截获航道和下滑道", command: "armApproach" },
    ] as const;
    const face = plate(deck, 0.66, 0.058, "#33373a", (stencil) => {
        ["CRS", "HDG", "IAS", "VS", "ALT"].forEach((name, i) =>
            stencil.text(knobs[i].x, -0.02, name, 0.01)
        );
        ["AP", "A/T", "APPR"].forEach((name, i) => stencil.text(buttons[i].x, -0.02, name, 0.01));
    });
    face.position.set(0, 0.357, AUTOPILOT_Z);
    for (const { x, label, step } of knobs) {
        batch.add(knob(0.0135, 0.022), materials.plastic, [x, 0.362, AUTOPILOT_Z + 0.011]);
        batch.add(box(0.003, 0.011, 0.002), materials.white, [x, 0.369, AUTOPILOT_Z + 0.023]);
        const object = hitZone(deck, [0.05, 0.055, 0.03], [x, 0.357, AUTOPILOT_Z + 0.012]);
        deck.controls.push({ label, object, interaction: "click", onStep: step });
    }
    for (const { x, label, command } of buttons) {
        const position: Triple = [x, 0.357, AUTOPILOT_Z + 0.004];
        batch.add(box(0.038, 0.018, 0.008, 0.003), materials.plastic, position);
        const object = hitZone(deck, [0.048, 0.04, 0.02], position);
        deck.controls.push({
            label,
            object,
            interaction: "click",
            onStep: () => ({ kind: "autoflight", command: { kind: command } }),
        });
    }
}

const ANNUNCIATORS = ["L FUEL", "R FUEL", "PARK BRK", "BATT OFF", "GEN OFF", "STALL", "FLAPS"];

function createAnnunciators(deck: Deck): void {
    const [canvas, context] = createCanvas(700, 56);
    const texture = colorTexture(canvas);
    const mesh = new Mesh(
        new PlaneGeometry(0.3, 0.024),
        new MeshBasicMaterial({ map: texture, toneMapped: false })
    );
    mesh.position.set(0.24, 0.006, PANEL_Z + 0.006);
    deck.group.add(mesh);
    let shown = -1;
    const paint = (lit: number) => {
        context.fillStyle = "#08090a";
        context.fillRect(0, 0, 700, 56);
        context.font = "bold 18px Arial, sans-serif";
        context.textAlign = "center";
        context.textBaseline = "middle";
        ANNUNCIATORS.forEach((name, i) => {
            const on = (lit & (1 << i)) !== 0;
            const colour = i === 5 ? "#ff3b30" : i === 6 ? "#8fe38a" : "#ffb020";
            context.fillStyle = on ? colour : "#17191b";
            context.fillRect(i * 100 + 3, 4, 94, 48);
            context.fillStyle = on ? "#101010" : "#54585b";
            context.fillText(name, i * 100 + 50, 29);
        });
        texture.needsUpdate = true;
    };
    deck.updaters.push(({ state, controls }) => {
        const powered = state.busVoltage > 1;
        const lit = powered
            ? (state.fuelLeft < 5 ? 1 : 0) |
              (state.fuelRight < 5 ? 2 : 0) |
              (controls.parkingBrake ? 4 : 0) |
              (controls.switches.battery ? 0 : 8) |
              (controls.switches.alternator && state.engine.running ? 0 : 16) |
              (state.stallWarning > 0.3 ? 32 : 0) |
              (state.flapAngle > 1 ? 64 : 0)
            : 0;
        if (lit !== shown) paint((shown = lit));
    });
}

/** Small status lamps drawn as one instanced mesh: autopilot modes and the three gear greens. */
function createLamps(deck: Deck): void {
    const green = new Color(0x38ff60);
    const off = new Color(0x16201a);
    const lamps: [Triple, (update: CockpitUpdate) => boolean][] = [
        [[-0.11, 0.374, AUTOPILOT_Z + 0.004], ({ autoflight }) => autoflight.autopilot],
        [[-0.05, 0.374, AUTOPILOT_Z + 0.004], ({ autoflight }) => autoflight.autothrottle],
        [
            [0.01, 0.374, AUTOPILOT_Z + 0.004],
            ({ autoflight }) => autoflight.approachArmed || autoflight.lateralMode === "localizer",
        ],
    ];
    const down = ({ state }: CockpitUpdate) => state.gearPosition > 0.99 && state.busVoltage > 1;
    for (const [x, y] of [
        [-0.114, 0.026],
        [-0.096, 0.004],
        [-0.078, 0.004],
    ]) {
        lamps.push([[x, y, PANEL_Z + 0.006], down]);
    }
    const mesh = new InstancedMesh(
        knob(0.0065, 0.004, 12),
        new MeshBasicMaterial({ toneMapped: false }),
        lamps.length
    );
    lamps.forEach(([position], i) => {
        mesh.setMatrixAt(i, new Matrix4().makeTranslation(...position));
        mesh.setColorAt(i, off);
    });
    deck.group.add(mesh);
    deck.updaters.push((update) => {
        for (let i = 0; i < lamps.length; i++) {
            mesh.setColorAt(i, lamps[i][1](update) ? green : off);
        }
        mesh.instanceColor!.needsUpdate = true;
    });
}

export function buildPanel(deck: Deck, options: CockpitOptions): void {
    const face = plate(deck, 1.32, 0.41, "#4a4f54", (stencil) => {
        // Plate centre is at y = 0.122 in the body frame.
        const text = (x: number, y: number, value: string, size?: number) =>
            stencil.text(x, y - 0.122, value, size);
        text(-0.165, 0.014, "LDG GEAR", 0.009);
        text(-0.165, 0.003, "UP", 0.008);
        text(-0.165, -0.068, "DN", 0.008);
        text(-0.096, 0.02, "NOSE  L   R", 0.007);
        text(-0.45, 0.012, "BARO", 0.01);
        text(-0.54, 0.012, "ENG START", 0.01);
        text(-0.565, -0.05, "L", 0.009);
        text(-0.515, -0.05, "R", 0.009);
        text(-0.45, -0.065, "PARK BRAKE", 0.009);
        text(0.24, 0.015, "ANNUNCIATOR", 0.008);
        stencil.frame(-0.54, -0.135, 0.11, 0.09);
        stencil.frame(0.5, -0.155, 0.2, 0.08);
        text(0.5, -0.045, "ENVIRONMENTAL", 0.009);
    });
    face.position.set(0, 0.122, PANEL_Z - 0.004);
    for (let i = 0; i < 4; i++) {
        deck.batch.add(knob(0.012, 0.016), deck.materials.plastic, [0.4 + i * 0.065, -0.02, -3.99]);
    }
    createScreens(deck, options);
    createAutopilotPanel(deck);
    createAnnunciators(deck);
    createLamps(deck);

    const baro: Triple = [-0.45, -0.002, PANEL_Z + 0.008];
    deck.batch.add(knob(0.015, 0.018), deck.materials.plastic, baro);
    deck.controls.push({
        label: "气压基准旋钮：左键或右键调整高度表拨正值",
        object: hitZone(deck, [0.05, 0.05, 0.03], baro),
        interaction: "click",
        onStep: (direction) => ({ kind: "changeAltimeterSetting", delta: direction * 0.01 }),
    });
}
