/** Boeing 747-400 main EICAS: four engines, gear, flaps, fuel and messages. */
import type { CockpitUpdate } from "../../core/types";
import { collectMessages, type Message } from "./alerts";
import { type FlightData, KILOGRAMS_PER_GALLON } from "./flight-data";
import { drawColumn } from "./gauges";
import { box, COLOR, type Context, intText, line, stroke, tenthText, text } from "./kit";

const messages: Message[] = [];
const COLUMNS = [78, 178, 318, 418];

function drawFlapTape(context: Context, update: CockpitUpdate) {
    const { state, controls, spec } = update;
    const landing = spec.flaps.landing;
    if (state.flapAngle < 0.5 && controls.flapLever < 0.5) return;
    const top = 420;
    const height = 220;
    const x = 690;
    const moving = Math.abs(state.flapAngle - controls.flapLever) > 0.5;
    context.fillStyle = "#c9ccd1";
    context.fillRect(x, top, 30, height * Math.min(1, state.flapAngle / landing));
    stroke(context, COLOR.white, 2.5);
    context.strokeRect(x, top, 30, height);
    const commanded = top + height * Math.min(1, controls.flapLever / landing);
    const color = moving ? COLOR.magenta : COLOR.green;
    stroke(context, color, 4);
    line(context, x - 10, commanded, x + 40, commanded);
    text(context, intText(controls.flapLever), x + 48, commanded, 30, color, "left");
    text(context, "F", x - 30, top + 70, 24, COLOR.cyan);
    text(context, "L", x - 30, top + 96, 24, COLOR.cyan);
    text(context, "A", x - 30, top + 122, 24, COLOR.cyan);
    text(context, "P", x - 30, top + 148, 24, COLOR.cyan);
    text(context, "S", x - 30, top + 174, 24, COLOR.cyan);
}

export function paintBoeingEngine(context: Context, update: CockpitUpdate, data: FlightData) {
    const { state } = update;
    for (let i = 0; i < 4; i++) {
        const engine = state.engines[i] ?? state.engine;
        const x = COLUMNS[i];
        const n1 = engine.lowSpool;
        drawColumn(context, x, 96, 210, n1 / 112, 101 / 112, tenthText(n1));
        if (engine.reverser > 0.01) {
            const color = engine.reverser > 0.95 ? COLOR.green : COLOR.amber;
            text(context, "REV", x, 24, 26, color);
        }
        const celsius = ((engine.exhaustGasTemperature - 32) * 5) / 9;
        drawColumn(context, x, 392, 150, celsius / 1000, 0.96, intText(celsius));
        text(context, tenthText(engine.highSpool), x, 612, 30);
        const flow = (engine.fuelFlow * KILOGRAMS_PER_GALLON) / 1000;
        text(context, tenthText(flow), x, 668, 30);
    }
    text(context, "N1", 248, 210, 30, COLOR.cyan);
    text(context, "EGT", 248, 466, 30, COLOR.cyan);
    text(context, "N2", 248, 612, 28, COLOR.cyan);
    text(context, "FF", 248, 668, 28, COLOR.cyan);
    stroke(context, COLOR.grey, 2);
    line(context, 30, 580, 466, 580);

    collectMessages(messages, update, data, "boeing");
    for (let i = 0; i < Math.min(messages.length, 7); i++) {
        const entry = messages[i];
        const color = entry.color === COLOR.green ? COLOR.white : entry.color;
        text(context, entry.text, 494, 34 + i * 34, 28, color, "left");
    }

    const gear = state.gearPosition;
    const down = gear > 0.99;
    const color = down ? COLOR.green : gear > 0.01 ? COLOR.amber : COLOR.white;
    box(context, 540, 296, 170, 52, color);
    text(context, down ? "DOWN" : gear > 0.01 ? "////" : "UP", 625, 323, 34, color);
    text(context, "GEAR", 625, 370, 26, COLOR.cyan);
    drawFlapTape(context, update);

    const fuel = ((state.fuelLeft + state.fuelRight) * KILOGRAMS_PER_GALLON) / 1000;
    text(context, "TOTAL FUEL", 494, 718, 28, COLOR.cyan, "left");
    text(context, tenthText(fuel), 720, 718, 34, COLOR.white, "right");
    text(context, "KGS X 1000", 494, 754, 24, COLOR.cyan, "left");
}
