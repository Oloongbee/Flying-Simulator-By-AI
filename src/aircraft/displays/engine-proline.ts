/** Pro Line 21 engine display for two turboprops, with flap, gear and trim status. */
import type { CockpitUpdate } from "../../core/types";
import { collectMessages, type Message } from "./alerts";
import { type FlightData, POUNDS_PER_GALLON } from "./flight-data";
import { type Dial, drawDial, drawGear, flapLabel } from "./gauges";
import { box, COLOR, type Context, intText, line, stroke, tenthText, text } from "./kit";

const DIAL: Dial = { radius: 80, start: 135, sweep: 270, maximum: 115, redline: 100, tick: 23 };
const ITT: Dial = { ...DIAL, maximum: 1000, redline: 820, tick: 200 };
const PROPELLER: Dial = { ...DIAL, maximum: 2000, redline: 1700, tick: 400 };
const FLAPS = ["UP", "APPROACH", "DOWN"];
const messages: Message[] = [];

export function paintProlineEngine(context: Context, update: CockpitUpdate, data: FlightData) {
    const { state, controls, spec } = update;
    let fuel = state.fuelLeft + state.fuelRight;
    fuel *= POUNDS_PER_GALLON;
    for (let i = 0; i < 2; i++) {
        const engine = state.engines[i] ?? state.engine;
        const x = i === 0 ? 200 : 600;
        const celsius = ((engine.exhaustGasTemperature - 32) * 5) / 9;
        drawDial(context, DIAL, x, 110, engine.torque, COLOR.white);
        box(context, x + 4, 130, 100, 40, COLOR.grey);
        text(context, intText(engine.torque), x + 96, 151, 36, COLOR.green, "right");
        drawDial(context, ITT, x, 300, celsius, COLOR.white);
        box(context, x + 4, 320, 100, 40, COLOR.grey);
        text(context, intText(celsius), x + 96, 341, 36, COLOR.green, "right");
        drawDial(context, PROPELLER, x, 490, engine.revolutionsPerMinute, COLOR.white);
        box(context, x + 4, 510, 100, 40, COLOR.grey);
        const speed = Math.round(engine.revolutionsPerMinute / 10) * 10;
        text(context, intText(speed), x + 96, 531, 36, COLOR.green, "right");
        if (engine.reverser > 0.01) {
            const color = engine.reverser > 0.95 ? COLOR.green : COLOR.amber;
            text(context, "BETA / REV", x, 462, 24, color);
        }
        text(context, tenthText(engine.highSpool), x, 604, 36, COLOR.green);
        const flow = Math.round((engine.fuelFlow * POUNDS_PER_GALLON) / 5) * 5;
        text(context, intText(flow), x, 652, 36, COLOR.green);
    }
    text(context, "TRQ %", 400, 110, 30);
    text(context, "ITT °C", 400, 300, 30);
    text(context, "PROP RPM", 400, 490, 30);
    text(context, "N1 %", 400, 604, 30);
    text(context, "FF PPH", 400, 652, 30);

    stroke(context, COLOR.grey, 2);
    line(context, 20, 690, 780, 690);
    line(context, 400, 702, 400, 860);
    line(context, 20, 872, 780, 872);
    text(context, "FLAPS", 40, 722, 26, COLOR.white, "left");
    const position = Math.min(1, state.flapAngle / spec.flaps.landing);
    box(context, 40, 762, 320, 16, COLOR.grey);
    context.fillStyle = COLOR.green;
    context.fillRect(40, 762, 320 * position, 16);
    for (let i = 0; i < spec.flapDetents.length; i++) {
        const markX = 40 + (320 * spec.flapDetents[i].degrees) / spec.flaps.landing;
        stroke(context, COLOR.white, 3);
        line(context, markX, 754, markX, 786);
    }
    text(context, flapLabel(update, FLAPS), 360, 722, 30, COLOR.green, "right");
    text(context, "PITCH TRIM", 40, 830, 26, COLOR.white, "left");
    const trim = controls.elevatorTrim;
    const label = trim > 0.005 ? "NU" : trim < -0.005 ? "DN" : "";
    text(context, tenthText(Math.abs(trim) * 10), 304, 830, 32, COLOR.green, "right");
    text(context, label, 316, 830, 26, COLOR.green, "left");

    text(context, "GEAR", 440, 722, 26, COLOR.white, "left");
    drawGear(context, state.gearPosition, 590, 788, 86);

    text(context, "FUEL LBS", 40, 900, 26, COLOR.white, "left");
    text(context, intText(Math.round(fuel / 10) * 10), 340, 900, 34, COLOR.green, "right");

    collectMessages(messages, update, data, "proline");
    for (let i = 0; i < Math.min(messages.length, 6); i++) {
        const column = i % 2;
        const y = 938 + Math.floor(i / 2) * 26;
        const entry = messages[i];
        text(context, entry.text, 40 + column * 390, y, 26, entry.color, "left");
    }
}
