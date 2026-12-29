/** Portrait displays of the A380: the shared Airbus pictures with a strip of extra pages below. */
import type { CockpitUpdate } from "../../core/types";
import { collectMessages, type Message } from "./alerts";
import {
    FEET_PER_METRE,
    type FlightData,
    KILOGRAMS_PER_GALLON,
    METRES_PER_NM,
} from "./flight-data";
import { type Dial, drawDial, drawFlaps, flapLabel } from "./gauges";
import { box, COLOR, type Context, createScreen, intText, line, type Painter } from "./kit";
import { stroke, tenthText, text } from "./kit";
import { createNavigationPainter } from "./navigation";
import { paintAirbusPfd } from "./pfd-airbus";
import { createSystemPainter } from "./system";
import type { CockpitDisplay, DisplayOptions } from "./types";

export type A380Screen = "primary" | "navigation" | "engine" | "system" | "information";

const WIDTH = 800;
export const PORTRAIT_HEIGHT = 1040;

const N1: Dial = { radius: 58, start: 180, sweep: 225, maximum: 110, redline: 101, tick: 10 };
const EGT: Dial = { radius: 46, start: 180, sweep: 180, maximum: 1000, redline: 915, tick: 250 };
const FLAPS = ["0", "1", "2", "3", "FULL"];
const COLUMNS = [100, 250, 550, 700];
const messages: Message[] = [];

function paintEngine(context: Context, update: CockpitUpdate, data: FlightData): void {
    const { state, controls } = update;
    for (let i = 0; i < 4; i++) {
        const engine = state.engines[i] ?? state.engine;
        const x = COLUMNS[i];
        drawDial(context, N1, x, 130, engine.lowSpool);
        box(context, x - 22, 140, 90, 38, COLOR.grey);
        text(context, tenthText(engine.lowSpool), x + 62, 160, 32, COLOR.green, "right");
        if (engine.reverser > 0.01) {
            box(context, x - 30, 80, 60, 32, COLOR.grey);
            const colour = engine.reverser > 0.95 ? COLOR.green : COLOR.amber;
            text(context, "REV", x, 97, 28, colour);
        }
        const celsius = ((engine.exhaustGasTemperature - 32) * 5) / 9;
        drawDial(context, EGT, x, 270, celsius);
        text(context, intText(celsius), x, 290, 30, COLOR.green);
        text(context, tenthText(engine.highSpool), x, 344, 32, COLOR.green);
        const flow = engine.fuelFlow * KILOGRAMS_PER_GALLON;
        text(context, intText(Math.round(flow / 10) * 10), x, 394, 32, COLOR.green);
    }
    text(context, "N1 %", 400, 130, 28);
    text(context, "EGT °C", 400, 270, 28);
    text(context, "N2 %", 400, 344, 28);
    text(context, "FF KG/H", 400, 394, 26);
    const lever = controls.throttle;
    let mode = lever > 0.95 ? "TOGA" : lever > 0.8 ? "FLX" : lever > 0.7 ? "CLB" : "";
    if (state.onGround && lever <= 0.8) mode = "IDLE";
    text(context, mode, 400, 42, 34, COLOR.cyan);

    const fuel = (state.fuelLeft + state.fuelRight) * KILOGRAMS_PER_GALLON;
    text(context, "FOB", 40, 470, 32, COLOR.white, "left");
    text(context, intText(Math.round(fuel / 100) * 100), 300, 470, 34, COLOR.green, "right");
    text(context, "KG", 314, 471, 26, COLOR.cyan, "left");
    stroke(context, COLOR.grey, 3);
    line(context, 16, 510, 784, 510);
    drawFlaps(context, update, 420, 590, 1.3);
    text(context, "S", 280, 560, 28);
    text(context, "F", 570, 560, 28);
    text(context, "FLAP", 420, 700, 26);
    if (state.flapAngle > 0.5) text(context, flapLabel(update, FLAPS), 420, 664, 36, COLOR.green);
    if (state.spoilerPosition > 0.02) text(context, "SPD BRK", 420, 540, 28, COLOR.green);
    line(context, 16, 730, 784, 730);
    collectMessages(messages, update, data, "airbus");
    let warnings = 0;
    let memos = 0;
    for (let i = 0; i < messages.length; i++) {
        const entry = messages[i];
        const memo = entry.color === COLOR.green;
        const row = memo ? memos++ : warnings++;
        if (row > 6) continue;
        text(context, entry.text, memo ? 470 : 24, 764 + row * 38, 30, entry.color, "left");
    }
}

/** Flap, speed brake and trim summary under the flight display. */
function paintPrimaryStrip(context: Context, update: CockpitUpdate): void {
    const { state, controls } = update;
    stroke(context, COLOR.grey, 3);
    line(context, 16, 812, 784, 812);
    const columns: [string, string][] = [
        ["FLAPS", flapLabel(update, FLAPS)],
        ["SPD BRK", state.spoilerPosition > 0.02 ? "EXT" : "RET"],
        [
            "TRIM",
            `${controls.elevatorTrim < -0.005 ? "DN" : "UP"} ${tenthText(
                Math.abs(controls.elevatorTrim) * 13.5
            )}`,
        ],
        ["GEAR", state.gearPosition > 0.99 ? "DOWN" : state.gearPosition < 0.01 ? "UP" : "..."],
    ];
    for (let i = 0; i < columns.length; i++) {
        const x = 110 + i * 193;
        text(context, columns[i][0], x, 860, 28, COLOR.white);
        text(context, columns[i][1], x, 906, 36, COLOR.green);
    }
    text(context, "ILS  110.30", 40, 984, 30, COLOR.magenta, "left");
    text(context, "RA", 560, 984, 28, COLOR.white, "left");
    const radio = Math.max(0, state.heightAboveGround * FEET_PER_METRE);
    text(context, intText(Math.min(2500, radio)), 720, 984, 36, COLOR.green, "right");
}

/** Vertical display: height against distance to the runway with the 3° path. */
function paintVerticalStrip(context: Context, update: CockpitUpdate): void {
    const { state, navigation } = update;
    const left = 90;
    const right = 770;
    const bottom = 1000;
    const top = 830;
    const feet = state.altitude * FEET_PER_METRE;
    const ceiling = Math.max(4000, Math.ceil((feet + 1000) / 2000) * 2000);
    const height = (value: number) => bottom - (value / ceiling) * (bottom - top);
    box(context, 0, 806, WIDTH, PORTRAIT_HEIGHT - 806, COLOR.black);
    stroke(context, COLOR.grey, 2);
    line(context, left, top - 10, left, bottom);
    line(context, left, bottom, right, bottom);
    for (let i = 1; i <= 2; i++) {
        const value = (ceiling / 2) * i;
        line(context, left - 8, height(value), left, height(value));
        text(context, intText(value), left - 12, height(value), 22, COLOR.white, "right");
    }
    const distance = navigation.distance;
    for (let miles = 0; miles <= 20; miles += 5) {
        const x = left + (miles / 20) * (right - left);
        text(context, intText(miles), x, 1022, 22);
    }
    if (distance > 0.1 && distance < 20) {
        const x = left + (distance / 20) * (right - left);
        const slope = distance * METRES_PER_NM * Math.tan(Math.PI / 60) * FEET_PER_METRE;
        stroke(context, COLOR.magenta, 3);
        line(context, left, bottom, x, height(Math.min(ceiling, slope)));
        box(context, x - 3, bottom - 8, 26, 8, COLOR.white);
    }
    stroke(context, COLOR.yellow, 5);
    const y = height(Math.min(ceiling, feet));
    line(context, left + 4, y, left + 40, y);
    line(context, left + 30, y - 14, left + 40, y);
}

/** Weights and the fuel burn of each engine under the system page. */
function paintSystemStrip(context: Context, update: CockpitUpdate): void {
    const { state, spec } = update;
    stroke(context, COLOR.grey, 3);
    line(context, 16, 800, 784, 800);
    for (let i = 0; i < 4; i++) {
        const engine = state.engines[i] ?? state.engine;
        const x = COLUMNS[i];
        text(context, `ENG ${i + 1}`, x, 840, 26);
        const flow = engine.fuelFlow * KILOGRAMS_PER_GALLON;
        text(context, intText(Math.round(flow / 10) * 10), x, 884, 32, COLOR.green);
    }
    text(context, "FF KG/H", 400, 884, 24, COLOR.cyan);
    text(context, "GW", 40, 964, 32, COLOR.white, "left");
    text(context, intText(spec.typicalMass), 300, 964, 34, COLOR.green, "right");
    text(context, "KG", 314, 965, 26, COLOR.cyan, "left");
    text(context, "CG 36.5 %", 560, 964, 30, COLOR.green, "left");
}

const PLAN = ["ZQQY  QINGYU", "QY701", "QY702", "QY703", "ZQQY  ILS 09"];

/** Flight plan page of the outer screens. */
function paintInformation(context: Context, update: CockpitUpdate): void {
    const { navigation, state } = update;
    text(context, "ACTIVE / F-PLN", 30, 50, 36, COLOR.white, "left");
    stroke(context, COLOR.grey, 3);
    line(context, 24, 84, 776, 84);
    for (let i = 0; i < PLAN.length; i++) {
        const y = 150 + i * 110;
        text(context, PLAN[i], 40, y, 38, i === 0 ? COLOR.green : COLOR.cyan, "left");
        line(context, 40, y + 44, 760, y + 44);
    }
    text(context, "DIST NM", 40, 760, 30, COLOR.white, "left");
    text(context, tenthText(navigation.distance), 360, 760, 38, COLOR.green, "right");
    text(context, "GS KT", 440, 760, 30, COLOR.white, "left");
    text(context, intText(state.groundSpeed), 760, 760, 38, COLOR.green, "right");
    for (const [index, label] of ["F-PLN", "PERF", "FUEL&LOAD", "WIND"].entries()) {
        box(context, 30 + index * 190, 940, 170, 60, COLOR.grey);
        text(context, label, 115 + index * 190, 972, 28);
    }
}

export function createA380Display(kind: A380Screen, options: DisplayOptions): CockpitDisplay {
    const navigation = createNavigationPainter(options);
    const system = createSystemPainter("airbus");
    const painters: Record<A380Screen, [number, Painter]> = {
        primary: [
            30,
            (context, update, data) => {
                paintAirbusPfd(context, update, data);
                paintPrimaryStrip(context, update);
            },
        ],
        navigation: [
            10,
            (context, update, data) => {
                navigation(context, update, data);
                paintVerticalStrip(context, update);
            },
        ],
        engine: [8, paintEngine],
        system: [
            5,
            (context, update) => {
                system(context, update);
                paintSystemStrip(context, update);
            },
        ],
        information: [2, paintInformation],
    };
    const [rate, painter] = painters[kind];
    return createScreen(WIDTH, PORTRAIT_HEIGHT, rate, painter);
}
