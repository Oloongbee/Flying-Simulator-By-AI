/** Speed tape, altitude tape and vertical speed scale shared by the three primary displays. */
import type { CockpitUpdate } from "../../core/types";
import type { FlightData } from "./flight-data";
import { box, COLOR, type Context, intText, line, padText, polygon, stroke, text } from "./kit";
import { drawReadout, drawTape, type Tape, tapeY } from "./tapes";
import type { DisplayStyle } from "./types";

const BUG_RIGHT = [0, 0, 22, -13, 22, 13];

function bar(context: Context, tape: Tape, value: number, from: number, to: number, x: number) {
    const top = Math.max(tape.centre - tape.half, tapeY(tape, value, to));
    const bottom = Math.min(tape.centre + tape.half, tapeY(tape, value, from));
    if (bottom > top) context.fillRect(x, top, 10, bottom - top);
}

/** Red (or amber) strip with black blocks. */
function barber(
    context: Context,
    tape: Tape,
    value: number,
    from: number,
    to: number,
    color: string
) {
    const x = tape.x + tape.width + 2;
    context.fillStyle = color;
    bar(context, tape, value, from, to, x);
    context.fillStyle = COLOR.black;
    const step = 20 / tape.pixelsPerUnit;
    const span = tape.half / tape.pixelsPerUnit;
    const first = Math.ceil((value - span) / step) * step;
    for (let mark = first; mark < value + span; mark += step) {
        if (mark >= from && mark + step / 2 <= to) {
            bar(context, tape, value, mark, mark + step / 2, x);
        }
    }
}

export function drawSpeed(
    context: Context,
    tape: Tape,
    update: CockpitUpdate,
    data: FlightData,
    style: DisplayStyle
): void {
    const { state, spec, autoflight } = update;
    const speed = state.indicatedAirspeed;
    const value = Math.max(40, speed);
    const right = tape.x + tape.width;
    const showTarget = spec.autoflight && autoflight.targetSpeed > 0;
    const targetColor = style === "airbus" ? COLOR.cyan : COLOR.magenta;
    drawTape(context, tape, value, 30);
    barber(context, tape, value, data.speedLimit, data.speedLimit + 200, COLOR.red);
    if (!state.onGround) {
        if (style === "airbus") {
            context.fillStyle = COLOR.amber;
            bar(context, tape, value, data.stallSpeed * 1.1, data.lowestSelectable, right + 2);
            barber(context, tape, value, data.stallSpeed, data.stallSpeed * 1.1, COLOR.amber);
            context.fillStyle = COLOR.red;
            bar(context, tape, value, 0, data.stallSpeed, right + 2);
        } else {
            context.fillStyle = COLOR.amber;
            bar(context, tape, value, data.stallSpeed * 1.06, data.stallSpeed * 1.25, right + 2);
            barber(context, tape, value, 0, data.stallSpeed * 1.06, COLOR.red);
        }
    }
    const marker = (mark: number, label: string) => {
        const y = tapeY(tape, value, mark);
        stroke(context, COLOR.green, 3);
        line(context, right - 4, y, right + 14, y);
        text(context, label, right + 26, y, 24, COLOR.green);
    };
    if (state.flapAngle < 0.5 && !state.onGround) {
        const y = tapeY(tape, value, spec.speeds.minimumClean);
        if (style === "airbus") {
            stroke(context, COLOR.green, 4);
            context.beginPath();
            context.arc(right + 2, y, 8, 0, Math.PI * 2);
            context.stroke();
        } else {
            marker(spec.speeds.minimumClean, "UP");
        }
    } else if (style === "airbus" && !state.onGround) {
        // F and S: the speeds at which to select the next flap step.
        if (state.flapAngle > 12) marker(spec.speeds.base, "F");
        else marker(spec.speeds.minimumClean * 0.9, "S");
    }
    if (state.onGround) marker(spec.speeds.rotate, style === "airbus" ? "1" : "VR");
    if (showTarget) {
        const y = tapeY(tape, value, autoflight.targetSpeed);
        stroke(context, targetColor, 3.5);
        polygon(context, right - 4, Math.max(tape.centre - tape.half, y), BUG_RIGHT);
        context.stroke();
    }
    context.restore();

    if (Math.abs(data.speedTrend) > 4 && !state.onGround) {
        const reach = tape.half / tape.pixelsPerUnit - 4;
        const trend = Math.max(-reach, Math.min(reach, data.speedTrend));
        const end = tapeY(tape, value, value + trend);
        const direction = data.speedTrend > 0 ? 1 : -1;
        stroke(context, style === "airbus" ? COLOR.yellow : COLOR.green, 3);
        line(context, right - 8, tape.centre, right - 8, end);
        line(context, right - 15, end + direction * 11, right - 8, end);
        line(context, right - 1, end + direction * 11, right - 8, end);
    }
    if (style === "airbus") {
        stroke(context, COLOR.yellow, 4);
        line(context, tape.x - 16, tape.centre, tape.x + 14, tape.centre);
        line(context, right - 20, tape.centre, right + 16, tape.centre);
    } else {
        const top = tape.centre - 30;
        box(context, tape.x - 8, top, tape.width - 6, 60, COLOR.white);
        const color = data.overspeed || data.stall ? COLOR.red : COLOR.white;
        if (speed < 30) text(context, "---", tape.x + tape.width / 2 - 10, tape.centre, 40);
        else drawReadout(context, speed, tape.x + tape.width - 24, tape.centre, 42, 1, color);
    }
    if (showTarget) {
        const y = tape.centre - tape.half - 22;
        text(context, intText(autoflight.targetSpeed), right - 6, y, 32, targetColor, "right");
    }
}

export function drawAltitude(
    context: Context,
    tape: Tape,
    update: CockpitUpdate,
    data: FlightData,
    style: DisplayStyle
): void {
    const { spec, autoflight } = update;
    const altitude = data.altitudeFeet;
    const color = style === "airbus" ? COLOR.cyan : COLOR.magenta;
    const target = autoflight.targetAltitude;
    drawTape(context, tape, altitude, -1000);
    // Ground reference rising from the bottom of the tape on approach.
    if (data.radioFeet < 600) {
        const y = tapeY(tape, altitude, altitude - data.radioFeet);
        stroke(context, style === "airbus" ? COLOR.red : COLOR.amber, 6);
        line(context, tape.x, y, tape.x + tape.width, y);
    }
    if (spec.autoflight) {
        const y = Math.max(
            tape.centre - tape.half,
            Math.min(tape.centre + tape.half, tapeY(tape, altitude, target))
        );
        stroke(context, color, 4);
        context.strokeRect(tape.x - 6, y - 26, 16, 52);
    }
    context.restore();
    const boxWidth = tape.width + 22;
    box(
        context,
        tape.x - 6,
        tape.centre - 32,
        boxWidth,
        64,
        style === "airbus" ? COLOR.yellow : COLOR.white
    );
    const digits = style === "airbus" ? COLOR.green : COLOR.white;
    drawReadout(context, altitude, tape.x + boxWidth - 14, tape.centre, 36, 20, digits);
    if (spec.autoflight) {
        const y = tape.centre - tape.half - 22;
        text(context, intText(target), tape.x + tape.width, y, 32, color, "right");
    }
}

/** Vertical speed scale with a compressed upper range, needle and hundreds readout. */
export function drawVerticalSpeed(
    context: Context,
    x: number,
    centre: number,
    half: number,
    update: CockpitUpdate,
    style: DisplayStyle
): void {
    const speed = update.state.verticalSpeed;
    const offset = (value: number) => {
        const magnitude = Math.min(6000, Math.abs(value));
        const fraction =
            magnitude < 1000
                ? (magnitude / 1000) * 0.45
                : magnitude < 2000
                  ? 0.45 + ((magnitude - 1000) / 1000) * 0.3
                  : 0.75 + ((magnitude - 2000) / 4000) * 0.25;
        return -Math.sign(value) * fraction * half;
    };
    context.fillStyle = style === "airbus" ? COLOR.tape : COLOR.panel;
    context.fillRect(x, centre - half - 14, 44, half * 2 + 28);
    stroke(context, COLOR.white, 2);
    for (let mark = -6; mark <= 6; mark++) {
        const magnitude = Math.abs(mark);
        if (magnitude > 2 && magnitude % 2 !== 0) continue;
        const y = centre + offset(mark * 1000);
        line(context, x + 18, y, x + 28, y);
        if (magnitude === 1 || magnitude === 2 || magnitude === 6) {
            text(context, intText(magnitude), x + 9, y, 20);
        }
    }
    const color = style === "airbus" ? COLOR.green : COLOR.white;
    stroke(context, color, 5);
    line(context, x + 74, centre, x + 20, centre + offset(speed));
    stroke(context, COLOR.yellow, 3);
    line(context, x, centre, x + 18, centre);
    if (Math.abs(speed) > 200) {
        const y = centre + offset(speed) + (speed > 0 ? -20 : 20);
        const hundreds = Math.min(99, Math.abs(speed) / 100);
        box(context, x + 6, y - 14, 36, 28, COLOR.black);
        text(context, padText(hundreds, 2), x + 24, y + 1, 24, color);
    }
}
