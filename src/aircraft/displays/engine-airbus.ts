/** Airbus upper ECAM: engine and warning display. */
import type { CockpitUpdate } from "../../core/types";
import { collectMessages, type Message } from "./alerts";
import { type FlightData, KILOGRAMS_PER_GALLON } from "./flight-data";
import { type Dial, drawDial, drawFlaps, flapLabel } from "./gauges";
import { box, COLOR, type Context, intText, line, stroke, tenthText, text } from "./kit";

const N1: Dial = { radius: 84, start: 180, sweep: 225, maximum: 110, redline: 101, tick: 10 };
const EGT: Dial = { radius: 66, start: 180, sweep: 180, maximum: 1000, redline: 915, tick: 250 };
const FLAPS = ["0", "1", "2", "3", "FULL"];
const messages: Message[] = [];

export function paintAirbusEngine(context: Context, update: CockpitUpdate, data: FlightData) {
    const { state, controls } = update;
    for (let i = 0; i < 2; i++) {
        const engine = state.engines[i] ?? state.engine;
        const x = i === 0 ? 170 : 470;
        drawDial(context, N1, x, 126, engine.lowSpool);
        text(context, "5", x - 56, 98, 24);
        text(context, "10", x + 46, 88, 24);
        box(context, x - 4, 140, 100, 40, COLOR.grey);
        text(context, tenthText(engine.lowSpool), x + 90, 161, 34, COLOR.green, "right");
        if (engine.reverser > 0.01) {
            const color = engine.reverser > 0.95 ? COLOR.green : COLOR.amber;
            box(context, x - 34, 58, 68, 36, COLOR.grey);
            text(context, "REV", x, 77, 30, color);
        }
        const celsius = ((engine.exhaustGasTemperature - 32) * 5) / 9;
        drawDial(context, EGT, x, 278, celsius);
        box(context, x - 44, 270, 88, 36, COLOR.grey);
        text(context, intText(celsius), x, 289, 30, COLOR.green);
        text(context, tenthText(engine.highSpool), x, 354, 34, COLOR.green);
        const flow = engine.fuelFlow * KILOGRAMS_PER_GALLON;
        text(context, intText(Math.round(flow / 10) * 10), x, 414, 34, COLOR.green);
    }
    const centre = 320;
    text(context, "N1", centre, 118, 30);
    text(context, "%", centre, 150, 24, COLOR.cyan);
    text(context, "EGT", centre, 260, 30);
    text(context, "°C", centre, 292, 24, COLOR.cyan);
    text(context, "N2", centre, 342, 30);
    text(context, "%", centre, 370, 22, COLOR.cyan);
    text(context, "FF", centre, 402, 30);
    text(context, "KG/H", centre, 430, 22, COLOR.cyan);

    const detent = controls.throttle;
    if (state.onGround || detent > 0.9) {
        text(
            context,
            detent > 0.95 ? "TOGA" : detent > 0.8 ? "FLX" : "IDLE",
            674,
            66,
            32,
            COLOR.cyan
        );
    } else {
        text(context, detent > 0.7 ? "CLB" : "", 674, 66, 32, COLOR.cyan);
    }

    stroke(context, COLOR.grey, 3);
    line(context, 16, 556, 784, 556);
    line(context, 476, 572, 476, 784);
    text(context, "FOB :", 40, 524, 32, COLOR.white, "left");
    const fuel = (state.fuelLeft + state.fuelRight) * KILOGRAMS_PER_GALLON;
    text(context, intText(Math.round(fuel / 100) * 100), 250, 524, 34, COLOR.green, "right");
    text(context, "KG", 264, 525, 26, COLOR.cyan, "left");

    drawFlaps(context, update, 616, 452, 0.85);
    text(context, "S", 532, 424, 26);
    text(context, "F", 716, 424, 26);
    text(context, "FLAP", 616, 530, 24);
    if (state.flapAngle > 0.5) text(context, flapLabel(update, FLAPS), 616, 496, 34, COLOR.green);
    if (state.spoilerPosition > 0.02) text(context, "SPD BRK", 616, 396, 26, COLOR.green);

    collectMessages(messages, update, data, "airbus");
    let warnings = 0;
    let memos = 0;
    for (let i = 0; i < messages.length; i++) {
        const entry = messages[i];
        const memo = entry.color === COLOR.green;
        const row = memo ? memos++ : warnings++;
        if (row > 5) continue;
        text(context, entry.text, memo ? 496 : 24, 590 + row * 36, 30, entry.color, "left");
    }
}
