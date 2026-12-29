/** F-16 left display (engine and fuel page) and the three round standby instruments. */
import type { CockpitUpdate } from "../../core/types";
import { COLOR, type Context, createScreen, intText, line, padText, stroke, text } from "./kit";
import { FEET_PER_METRE, POUNDS_PER_GALLON } from "./flight-data";
import type { CockpitDisplay } from "./types";

const TAU = Math.PI * 2;

function arcGauge(
    context: Context,
    x: number,
    y: number,
    label: string,
    value: number,
    full: number,
    shown: string,
    color = COLOR.green
): void {
    const start = Math.PI * 0.75;
    const angle = start + Math.min(1, Math.max(0, value / full)) * Math.PI * 1.5;
    stroke(context, COLOR.grey, 6);
    context.beginPath();
    context.arc(x, y, 90, start, Math.PI * 2.25);
    context.stroke();
    stroke(context, color, 8);
    line(context, x, y, x + Math.cos(angle) * 88, y + Math.sin(angle) * 88);
    text(context, label, x, y - 30, 30, COLOR.cyan);
    text(context, shown, x + 30, y + 60, 46, color);
}

function paintStatus(context: Context, update: CockpitUpdate): void {
    const { state, controls } = update;
    const engine = state.engine;
    const burner = engine.running && controls.throttle > (update.spec.afterburner ?? 1);
    const running = engine.running ? engine.powerFraction : 0;
    const nozzle = !engine.running || burner ? 95 : Math.max(5, 90 - controls.throttle * 110);
    const celsius = ((engine.exhaustGasTemperature - 32) * 5) / 9;
    text(context, "ENG", 400, 44, 40, COLOR.white);
    arcGauge(context, 140, 170, "RPM %", engine.highSpool, 110, intText(engine.highSpool));
    arcGauge(context, 400, 170, "FTIT °C", celsius, 1200, intText(celsius / 10) + "0");
    arcGauge(context, 660, 170, "NOZ %", nozzle, 100, intText(nozzle));
    arcGauge(context, 140, 390, "OIL PSI", engine.oilPressure, 100, intText(engine.oilPressure));
    const flow = engine.fuelFlow * POUNDS_PER_GALLON;
    arcGauge(context, 400, 390, "FF PPH", flow, 60000, intText(flow / 100) + "00");
    arcGauge(context, 660, 390, "THRUST %", running * 100, 100, intText(running * 100));
    text(context, burner ? "A/B" : "MIL", 400, 505, 44, burner ? COLOR.amber : COLOR.grey);

    text(context, "FUEL LBS", 400, 570, 36, COLOR.cyan);
    const left = state.fuelLeft * POUNDS_PER_GALLON;
    const right = state.fuelRight * POUNDS_PER_GALLON;
    for (const [x, name, value] of [
        [180, "FWD", left],
        [620, "AFT", right],
    ] as const) {
        text(context, name, x, 620, 30, COLOR.grey);
        text(context, padText(value, 4), x, 672, 60, COLOR.green);
    }
    text(context, "TOTAL " + intText((left + right) / 10) + "0", 400, 735, 46, COLOR.white);
    const gear = state.gearPosition > 0.99 ? "DN" : state.gearPosition < 0.01 ? "UP" : "--";
    text(context, "GEAR " + gear, 180, 785, 28, gear === "--" ? COLOR.amber : COLOR.white);
    text(context, "SPD BRK " + intText(state.spoilerPosition * 100), 600, 785, 28, COLOR.white);
}

export const createF16StatusDisplay = (): CockpitDisplay => createScreen(800, 800, 8, paintStatus);

function dial(context: Context, x: number, label: string): void {
    context.fillStyle = "#0c0d0f";
    context.beginPath();
    context.arc(x, 128, 126, 0, TAU);
    context.fill();
    text(context, label, x, 172, 24, COLOR.grey);
}

function needle(context: Context, x: number, turns: number, length: number, width: number): void {
    const angle = turns * TAU - Math.PI / 2;
    stroke(context, COLOR.white, width);
    line(context, x, 128, x + Math.cos(angle) * length, 128 + Math.sin(angle) * length);
}

function ticks(context: Context, x: number, count: number): void {
    stroke(context, COLOR.white, 3);
    for (let i = 0; i < count; i++) {
        const angle = (i / count) * TAU - Math.PI / 2;
        const [c, s] = [Math.cos(angle), Math.sin(angle)];
        line(context, x + c * 104, 128 + s * 104, x + c * 120, 128 + s * 120);
    }
}

function paintStandby(context: Context, update: CockpitUpdate): void {
    const { state } = update;
    dial(context, 128, "KIAS x100");
    ticks(context, 128, 8);
    for (let i = 0; i < 8; i++) {
        const angle = (i / 8) * TAU - Math.PI / 2;
        text(context, intText(i), 128 + Math.cos(angle) * 84, 128 + Math.sin(angle) * 84, 26);
    }
    needle(context, 128, state.indicatedAirspeed / 800, 108, 8);

    // Attitude ball.
    context.save();
    context.beginPath();
    context.arc(384, 128, 124, 0, TAU);
    context.clip();
    context.translate(384, 128);
    context.rotate((-state.bank * Math.PI) / 180);
    const horizon = state.pitch * 3;
    context.fillStyle = COLOR.sky;
    context.fillRect(-200, -500, 400, 500 + horizon);
    context.fillStyle = COLOR.ground;
    context.fillRect(-200, horizon, 400, 500);
    stroke(context, COLOR.white, 4);
    line(context, -124, horizon, 124, horizon);
    context.restore();
    stroke(context, COLOR.yellow, 8);
    line(context, 314, 128, 362, 128);
    line(context, 406, 128, 454, 128);

    const feet = state.altitude * FEET_PER_METRE;
    dial(context, 640, "ALT FT");
    ticks(context, 640, 10);
    needle(context, 640, (feet % 1000) / 1000, 110, 6);
    needle(context, 640, (feet % 10000) / 10000, 70, 11);
    text(context, intText(feet / 20) + "0", 640, 80, 34, COLOR.green);
}

export const createF16StandbyDisplay = (): CockpitDisplay =>
    createScreen(768, 256, 15, paintStandby);
