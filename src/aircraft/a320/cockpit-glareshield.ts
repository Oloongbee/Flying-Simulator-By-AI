/** Flight control unit, barometer panels and attention lamps on the A320 glareshield. */
import type { AutoflightCommand, AutoflightState, CockpitAction } from "../../core/types";
import { box, Triple } from "../cockpit/geometry";
import type { Deck } from "../flightdeck/deck";
import { createGlareshield } from "../flightdeck/glareshield";
import { LAMP } from "../flightdeck/indicators";
import type { Surface } from "../flightdeck/surface";

const command = (value: AutoflightCommand): CockpitAction => ({
    kind: "autoflight",
    command: value,
});

const padded = (value: number, digits: number) => String(Math.round(value)).padStart(digits, "0");

const signed = (value: number) =>
    `${value < 0 ? "-" : "+"}${padded(Math.abs(value), 4).replace(/00$/, "oo")}`;

const WINDOW_COLOR = "#ffd27a";

function createSelectors(deck: Deck, face: Surface): void {
    const { batch, materials, indicators } = deck;
    const selectors = [
        {
            x: -0.215,
            title: "SPD",
            label: "速度旋钮：左键或滚轮调节目标速度（节）",
            turn: (delta: number) => command({ kind: "changeSpeed", delta }),
            value: (state: AutoflightState) => padded(state.targetSpeed, 3),
        },
        {
            x: -0.095,
            title: "HDG",
            label: "航向旋钮：调节目标航向（度）",
            turn: (delta: number) => command({ kind: "changeHeading", delta }),
            value: (state: AutoflightState) => padded(((state.targetHeading % 360) + 360) % 360, 3),
        },
        {
            x: 0.095,
            title: "ALT",
            label: "高度旋钮：调节目标高度（每格100英尺）",
            turn: (delta: number) => command({ kind: "changeAltitude", delta: delta * 100 }),
            value: (state: AutoflightState) => padded(state.targetAltitude, 5),
        },
        {
            x: 0.225,
            title: "V/S",
            label: "升降率旋钮：调节目标升降率（每格100英尺每分钟）",
            turn: (delta: number) => command({ kind: "changeVerticalSpeed", delta: delta * 100 }),
            value: (state: AutoflightState) =>
                state.verticalMode === "verticalSpeed"
                    ? signed(state.targetVerticalSpeed)
                    : "-----",
        },
    ];
    for (const item of selectors) {
        face.paint.text(item.x + 0.008, 0.035, item.title, 0.012);
        face.paint.rect(item.x + 0.008, 0.013, 0.078, 0.029, "#090a0b", 0.002);
        indicators.readout({
            surface: face,
            x: item.x + 0.008,
            y: 0.013,
            width: 0.072,
            height: 0.026,
            color: WINDOW_COLOR,
            value: ({ autoflight }) => item.value(autoflight),
        });
        face.knob(batch, materials.darkMetal, materials.white, item.x, -0.022, 0.014, 0.022);
        deck.click(
            item.label,
            deck.hit([0.05, 0.036, 0.04], face.triple(item.x, -0.022, 0.02)),
            item.turn
        );
    }
}

function createModeButtons(deck: Deck, face: Surface): void {
    const { batch, materials, indicators } = deck;
    const buttons = [
        {
            x: -0.155,
            text: "LOC",
            label: "航向道按钮：预位进近",
            action: command({ kind: "armApproach" }),
            active: (state: AutoflightState) =>
                state.lateralMode === "localizer" || state.approachArmed,
        },
        {
            x: -0.04,
            text: "AP1",
            label: "自动驾驶按钮",
            action: command({ kind: "toggleAutopilot" }),
            active: (state: AutoflightState) => state.autopilot,
        },
        { x: 0, text: "AP2", label: "", action: null, active: () => false },
        {
            x: 0.04,
            text: "A/THR",
            label: "自动推力按钮",
            action: command({ kind: "toggleAutothrottle" }),
            active: (state: AutoflightState) => state.autothrottle,
        },
        {
            x: 0.16,
            text: "APPR",
            label: "进近按钮：预位航向道和下滑道",
            action: command({ kind: "armApproach" }),
            active: (state: AutoflightState) =>
                state.approachArmed || state.verticalMode === "glideSlope",
        },
    ];
    for (const item of buttons) {
        face.paint.rect(item.x, -0.022, 0.035, 0.028, "#17191c", 0.003);
        face.paint.text(item.x, -0.028, item.text, item.text.length > 3 ? 0.01 : 0.012);
        face.raise(batch, materials.bezel, item.x, -0.022, 0.035, 0.028, 0.006);
        indicators.lamp(face, item.x, -0.015, 0.022, 0.004, 0.0075, ({ autoflight }) =>
            item.active(autoflight) ? LAMP.green : LAMP.off
        );
        const { action } = item;
        if (!action) continue;
        const zone = deck.hit([0.037, 0.032, 0.012], face.triple(item.x, -0.022, 0.01));
        deck.click(item.label, zone, () => action);
    }
}

function createSidePanel(deck: Deck, face: Surface, side: number): void {
    const { batch, materials, indicators } = deck;
    const x = side * 0.5;
    const { paint } = face;
    paint.frame(x, 0, 0.25, 0.078);
    paint.text(x - 0.075, 0.029, "BARO inHg", 0.01);
    paint.rect(x - 0.075, 0.01, 0.07, 0.024, "#090a0b", 0.002);
    indicators.readout({
        surface: face,
        x: x - 0.075,
        y: 0.01,
        width: 0.064,
        height: 0.022,
        color: WINDOW_COLOR,
        value: ({ instruments }) => instruments.altimeterSetting.toFixed(2),
    });
    face.knob(batch, materials.darkMetal, materials.white, x - 0.075, -0.022, 0.012);
    deck.click(
        "气压旋钮：调节高度表修正气压",
        deck.hit([0.06, 0.032, 0.04], face.triple(x - 0.075, -0.022, 0.015)),
        (direction) => ({ kind: "changeAltimeterSetting", delta: direction * 0.01 })
    );
    ["CSTR", "WPT", "VOR", "NDB", "ARPT"].forEach((text, index) => {
        const across = x - 0.022 + index * 0.031;
        paint.rect(across, 0.018, 0.027, 0.022, "#17191c", 0.002);
        paint.text(across, 0.015, text, 0.0085);
        face.raise(batch, materials.bezel, across, 0.018, 0.027, 0.022, 0.005);
    });
    paint.text(x + 0.008, -0.004, "ROSE NAV ARC", 0.008);
    paint.text(x + 0.085, -0.004, "10 20 40", 0.008);
    face.knob(batch, materials.plastic, materials.white, x + 0.008, -0.023, 0.011);
    face.knob(batch, materials.plastic, materials.white, x + 0.085, -0.023, 0.011);

    // Attention getters at the outer end.
    const warning = side * 0.74;
    for (const [offset, lines] of [
        [0.02, ["MASTER", "WARN"]],
        [-0.022, ["MASTER", "CAUT"]],
    ] as [number, string[]][]) {
        paint.rect(warning, offset, 0.05, 0.034, "#17191c", 0.004);
        paint.text(warning, offset + 0.007, lines[0], 0.01);
        paint.text(warning, offset - 0.007, lines[1], 0.01);
        face.raise(batch, materials.bezel, warning, offset, 0.05, 0.034, 0.008);
    }
}

export function createGlareshieldPanel(deck: Deck, sill: Triple[]): void {
    const face = createGlareshield(deck, sill, -0.62);
    face.paint.frame(0, 0, 0.62, 0.08);
    face.mount(deck.batch, box(0.62, 0.006, 0.01), deck.materials.darkMetal, 0, -0.043, 0.004);
    createSelectors(deck, face);
    createModeButtons(deck, face);
    for (const side of [-1, 1]) createSidePanel(deck, face, side);
}
