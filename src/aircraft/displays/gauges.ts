/** Round and linear engine gauges and the status graphics shared by the engine displays. */
import type { CockpitUpdate } from "../../core/types";
import { box, COLOR, type Context, line, polygon, stroke, text } from "./kit";

const radians = Math.PI / 180;

export interface Dial {
    radius: number;
    /** Canvas angles in degrees: 0 points right, positive is clockwise. */
    start: number;
    sweep: number;
    maximum: number;
    /** Values from here up are red. */
    redline: number;
    /** Values between labelled ticks; 0 for none. */
    tick: number;
}

export function drawDial(
    context: Context,
    dial: Dial,
    x: number,
    y: number,
    value: number,
    needle: string = COLOR.green
): void {
    const { radius, start, sweep, maximum, redline, tick } = dial;
    const angle = (amount: number) =>
        (start + (Math.max(0, Math.min(maximum, amount)) / maximum) * sweep) * radians;
    stroke(context, COLOR.white, 3);
    context.beginPath();
    context.arc(x, y, radius, start * radians, angle(redline));
    context.stroke();
    stroke(context, COLOR.red, 6);
    context.beginPath();
    context.arc(x, y, radius, angle(redline), angle(maximum));
    context.stroke();
    stroke(context, COLOR.white, 2.5);
    for (let mark = 0; tick > 0 && mark <= maximum; mark += tick) {
        const cosine = Math.cos(angle(mark));
        const sine = Math.sin(angle(mark));
        const inner = radius - 9;
        line(context, x + cosine * inner, y + sine * inner, x + cosine * radius, y + sine * radius);
    }
    stroke(context, value > redline ? COLOR.red : needle, 5);
    const pointer = angle(value);
    line(context, x, y, x + Math.cos(pointer) * (radius + 8), y + Math.sin(pointer) * (radius + 8));
}

/** Boeing style vertical scale with a filled column and the digits in a box above. */
export function drawColumn(
    context: Context,
    x: number,
    top: number,
    height: number,
    fraction: number,
    redline: number,
    label: string
): void {
    const clamped = Math.max(0, Math.min(1, fraction));
    const bottom = top + height;
    const over = fraction > redline;
    context.fillStyle = over ? COLOR.red : "#c9ccd1";
    context.fillRect(x - 13, bottom - clamped * height, 26, clamped * height);
    stroke(context, COLOR.white, 2.5);
    line(context, x - 14, top, x - 14, bottom);
    line(context, x - 14, bottom, x + 14, bottom);
    stroke(context, COLOR.red, 5);
    const red = bottom - redline * height;
    line(context, x - 14, red, x + 22, red);
    box(context, x - 40, top - 48, 80, 38, COLOR.white);
    text(context, label, x + 34, top - 28, 30, over ? COLOR.red : COLOR.white, "right");
}

/** Wing section with the flap surface at its angle and the detent label. */
export function drawFlaps(
    context: Context,
    update: CockpitUpdate,
    x: number,
    y: number,
    scale: number
): void {
    const { state, controls, spec } = update;
    const landing = spec.flaps.landing;
    const fraction = Math.min(1, state.flapAngle / landing);
    const commanded = Math.min(1, controls.flapLever / landing);
    const moving = Math.abs(state.flapAngle - controls.flapLever) > 0.5;
    context.fillStyle = COLOR.grey;
    polygon(context, x, y, [-60 * scale, 0, -30 * scale, -18, 40 * scale, -14, 46 * scale, 6]);
    context.fill();
    // Slat in front, flap behind.
    stroke(context, COLOR.green, 7);
    line(
        context,
        x - (66 + fraction * 26) * scale,
        y + 2 + fraction * 22,
        x - (40 + fraction * 30) * scale,
        y - 12 + fraction * 14
    );
    const flapX = x + (52 + fraction * 40) * scale;
    const flapY = y + 4 + fraction * 34;
    line(context, flapX, flapY, flapX + 46 * scale, flapY + 2 + fraction * 22);
    stroke(context, COLOR.white, 3);
    for (let i = 1; i < spec.flapDetents.length; i++) {
        const step = spec.flapDetents[i].degrees / landing;
        const markX = x + (52 + step * 40) * scale + 46 * scale;
        const markY = y + 6 + step * 56;
        line(context, markX + 2, markY + 6, markX + 8, markY + 6);
    }
    if (moving) {
        stroke(context, COLOR.cyan, 3);
        context.strokeRect(
            x + (52 + commanded * 40) * scale + 46 * scale - 6,
            y + 1 + commanded * 56,
            20,
            20
        );
    }
}

/** Label of the detent at or just above the present flap angle. */
export function flapLabel(update: CockpitUpdate, english: readonly string[]): string {
    const detents = update.spec.flapDetents;
    for (let i = 0; i < detents.length; i++) {
        if (detents[i].degrees >= update.state.flapAngle - 0.5) return english[i];
    }
    return english[english.length - 1];
}

/** Three wheel boxes: green down, amber hatched in transit, grey up. */
export function drawGear(
    context: Context,
    position: number,
    x: number,
    y: number,
    spread: number
): void {
    for (let i = -1; i <= 1; i++) {
        const left = x + i * spread;
        const top = i === 0 ? y - 14 : y;
        const down = position > 0.99;
        const color = down ? COLOR.green : position > 0.01 ? COLOR.amber : COLOR.grey;
        stroke(context, color, 3);
        polygon(context, left, top, [-26, -18, 26, -18, 0, 26]);
        context.stroke();
        text(context, down ? "DN" : position > 0.01 ? "///" : "UP", left, top - 3, 20, color);
    }
}
