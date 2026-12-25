/** Mode control panel and EFIS controls on the 747 glareshield. */
import type { AutoflightCommand, AutoflightState, CockpitAction } from "../../core/types";
import type { Triple } from "../cockpit/geometry";
import type { Deck } from "../flightdeck/deck";
import { createGlareshield } from "../flightdeck/glareshield";
import { LAMP } from "../flightdeck/indicators";
import type { Surface } from "../flightdeck/surface";

const command = (value: AutoflightCommand): CockpitAction => ({
    kind: "autoflight",
    command: value,
});

const padded = (value: number, digits: number) => String(Math.round(value)).padStart(digits, "0");

const WINDOW_COLOR = "#f4f0d8";

function createWindows(deck: Deck, face: Surface): void {
    const { batch, materials, indicators } = deck;
    const selectors = [
        {
            x: -0.215,
            title: "IAS/MACH",
            label: "速度旋钮：左键或滚轮调节目标速度（节）",
            turn: (delta: number) => command({ kind: "changeSpeed", delta }),
            value: (state: AutoflightState) => padded(state.targetSpeed, 3),
        },
        {
            x: -0.08,
            title: "HDG",
            label: "航向旋钮：调节目标航向（度）",
            turn: (delta: number) => command({ kind: "changeHeading", delta }),
            value: (state: AutoflightState) => padded(((state.targetHeading % 360) + 360) % 360, 3),
        },
        {
            x: 0.075,
            title: "VERT SPD",
            label: "升降率旋钮：调节目标升降率（每格100英尺每分钟）",
            turn: (delta: number) => command({ kind: "changeVerticalSpeed", delta: delta * 100 }),
            value: (state: AutoflightState) => {
                if (state.verticalMode !== "verticalSpeed") return "";
                const rate = Math.round(state.targetVerticalSpeed);
                return rate > 0 ? `+${rate}` : String(rate);
            },
        },
        {
            x: 0.195,
            title: "ALTITUDE",
            label: "高度旋钮：调节目标高度（每格100英尺）",
            turn: (delta: number) => command({ kind: "changeAltitude", delta: delta * 100 }),
            value: (state: AutoflightState) => padded(state.targetAltitude, 5),
        },
    ];
    for (const item of selectors) {
        face.paint.text(item.x, 0.035, item.title, 0.01);
        face.paint.rect(item.x, 0.017, 0.074, 0.025, "#090a0b", 0.002);
        indicators.readout({
            surface: face,
            x: item.x,
            y: 0.017,
            width: 0.069,
            height: 0.022,
            color: WINDOW_COLOR,
            value: ({ autoflight }) => item.value(autoflight),
        });
        face.knob(batch, materials.plastic, materials.white, item.x, -0.021, 0.013, 0.022);
        deck.click(
            item.label,
            deck.hit([0.046, 0.034, 0.04], face.triple(item.x, -0.021, 0.02)),
            item.turn
        );
    }
}

function createButtons(deck: Deck, face: Surface): void {
    const { batch, materials, indicators } = deck;
    const approach = (state: AutoflightState) =>
        state.approachArmed || state.verticalMode === "glideSlope";
    const buttons = [
        {
            x: -0.29,
            y: -0.02,
            text: "A/T ARM",
            label: "自动油门预位按钮",
            action: command({ kind: "toggleAutothrottle" }),
            active: (state: AutoflightState) => state.autothrottle,
        },
        { x: -0.147, y: -0.022, text: "LNAV", label: "", action: null, active: () => false },
        {
            x: 0.008,
            y: -0.022,
            text: "LOC",
            label: "航向道按钮：预位进近",
            action: command({ kind: "armApproach" }),
            active: (state: AutoflightState) =>
                state.lateralMode === "localizer" || state.approachArmed,
        },
        {
            x: 0.135,
            y: -0.022,
            text: "APP",
            label: "进近按钮：预位航向道和下滑道",
            action: command({ kind: "armApproach" }),
            active: approach,
        },
        ...["L", "C", "R"].map((side, index) => ({
            x: 0.265 + index * 0.033,
            y: 0.0,
            text: side,
            label: `自动驾驶接通按钮（${["左", "中", "右"][index]}）`,
            action: command({ kind: "toggleAutopilot" }),
            active: (state: AutoflightState) => state.autopilot && index === 1,
        })),
    ];
    face.paint.text(0.298, 0.03, "A/P ENGAGE", 0.01);
    for (const item of buttons) {
        const width = item.text.length > 1 ? 0.042 : 0.029;
        face.paint.rect(item.x, item.y, width, 0.028, "#17191c", 0.003);
        face.paint.text(item.x, item.y - 0.005, item.text, item.text.length > 4 ? 0.009 : 0.011);
        face.raise(batch, materials.bezel, item.x, item.y, width, 0.028, 0.006);
        indicators.lamp(
            face,
            item.x,
            item.y + 0.007,
            width * 0.6,
            0.004,
            0.0075,
            ({ autoflight }) => (item.active(autoflight) ? LAMP.green : LAMP.off)
        );
        const { action } = item;
        if (!action) continue;
        const zone = deck.hit([width, 0.032, 0.012], face.triple(item.x, item.y, 0.01));
        deck.click(item.label, zone, () => action);
    }
}

function createEfis(deck: Deck, face: Surface, side: number): void {
    const { batch, materials, indicators } = deck;
    const x = side * 0.53;
    const { paint } = face;
    paint.frame(x, 0, 0.27, 0.078);
    paint.text(x - 0.085, 0.029, "BARO", 0.01);
    paint.rect(x - 0.085, 0.01, 0.068, 0.023, "#090a0b", 0.002);
    indicators.readout({
        surface: face,
        x: x - 0.085,
        y: 0.01,
        width: 0.064,
        height: 0.021,
        color: WINDOW_COLOR,
        value: ({ instruments }) => instruments.altimeterSetting.toFixed(2),
    });
    face.knob(batch, materials.plastic, materials.white, x - 0.085, -0.022, 0.012);
    deck.click(
        "气压旋钮：调节高度表修正气压",
        deck.hit([0.06, 0.032, 0.04], face.triple(x - 0.085, -0.022, 0.015)),
        (direction) => ({ kind: "changeAltimeterSetting", delta: direction * 0.01 })
    );
    paint.text(x - 0.012, 0.029, "MINS", 0.01);
    face.knob(batch, materials.plastic, materials.white, x - 0.012, 0.004, 0.013);
    paint.text(x + 0.072, 0.029, "APP VOR MAP PLN", 0.009);
    face.knob(batch, materials.plastic, materials.white, x + 0.047, 0.004, 0.013);
    face.knob(batch, materials.plastic, materials.white, x + 0.1, 0.004, 0.013);
    ["WXR", "STA", "WPT", "ARPT"].forEach((text, index) => {
        const across = x - 0.012 + index * 0.038;
        paint.rect(across, -0.025, 0.033, 0.02, "#17191c", 0.002);
        paint.text(across, -0.025, text, 0.0085);
        face.raise(batch, materials.bezel, across, -0.025, 0.033, 0.02, 0.005);
    });
    const warning = side * 0.755;
    for (const [offset, lines, color] of [
        [0.018, "WARNING", "#ff7a6a"],
        [-0.02, "CAUTION", "#ffbf55"],
    ] as [number, string, string][]) {
        paint.rect(warning, offset, 0.06, 0.03, "#17191c", 0.004);
        paint.text(warning, offset, lines, 0.01, color);
        face.raise(batch, materials.bezel, warning, offset, 0.06, 0.03, 0.008);
    }
}

export function createGlareshieldPanel(deck: Deck, sill: Triple[]): void {
    const face = createGlareshield(deck, sill, -0.62);
    face.paint.frame(0, 0, 0.74, 0.082);
    createWindows(deck, face);
    createButtons(deck, face);
    for (const side of [-1, 1]) createEfis(deck, face, side);
}
