/** Vertical speed and altitude tapes, rolling digit drums and heading strips. */
import { COLOR, type Context, intText, line, stroke, text } from "./kit";

export interface Tape {
    x: number;
    width: number;
    /** Vertical position of the current value and visible half height. */
    centre: number;
    half: number;
    pixelsPerUnit: number;
    minor: number;
    major: number;
    /** Side of the ticks. */
    ticks: "left" | "right";
    size: number;
    background: string;
}

export const tapeY = (tape: Tape, current: number, value: number): number =>
    tape.centre - (value - current) * tape.pixelsPerUnit;

/** Draws background and scale and leaves the context clipped; the caller restores it. */
export function drawTape(context: Context, tape: Tape, value: number, lowest: number): void {
    const { x, width, centre, half, major, minor } = tape;
    context.save();
    context.beginPath();
    context.rect(x - 24, centre - half, width + 48, half * 2);
    context.clip();
    context.fillStyle = tape.background;
    context.fillRect(x, centre - half, width, half * 2);
    stroke(context, COLOR.white, 2.5);
    const span = half / tape.pixelsPerUnit;
    const first = Math.ceil(Math.max(lowest, value - span - minor) / minor) * minor;
    const edge = tape.ticks === "right" ? x + width : x;
    const inward = tape.ticks === "right" ? -1 : 1;
    for (let mark = first; mark <= value + span + minor; mark += minor) {
        const y = tapeY(tape, value, mark);
        const big = mark % major === 0;
        line(context, edge, y, edge + inward * (big ? 16 : 10), y);
        if (big) {
            const textX = tape.ticks === "right" ? edge - 22 : edge + 22;
            const align = tape.ticks === "right" ? "right" : "left";
            text(context, intText(mark), textX, y, tape.size, COLOR.white, align);
        }
    }
}

/**
 * Rolling digits: the part above `step * 10…` stays still, the last one or two digits scroll.
 * `step` is the value between two drum lines (1 for speed, 20 for altitude).
 */
export function drawReadout(
    context: Context,
    value: number,
    right: number,
    y: number,
    size: number,
    step: 1 | 20,
    color: string
): void {
    const clean = Math.max(0, value);
    const modulus = step === 1 ? 10 : 100;
    const digits = step === 1 ? 1 : 2;
    const drumWidth = size * 0.55 * digits;
    const lower = Math.floor(clean / step) * step;
    const fraction = (clean - lower) / step;
    context.save();
    context.beginPath();
    context.rect(right - drumWidth - 2, y - size * 0.73, drumWidth + 4, size * 1.46);
    context.clip();
    for (let offset = -1; offset <= 2; offset++) {
        const shown = (((lower + offset * step) % modulus) + modulus) % modulus;
        const drumY = y - (offset - fraction) * size * 0.82;
        const label = step === 20 && shown === 0 ? "00" : intText(shown);
        text(context, label, right, drumY, size * 0.86, color, "right");
    }
    context.restore();
    // The fixed digits carry over while the drum passes from 9 (or 80) to 0.
    const carry = lower % modulus === modulus - step ? fraction : 0;
    const upper = Math.floor(lower / modulus);
    const left = right - drumWidth - 3;
    context.save();
    context.beginPath();
    context.rect(left - size * 2.4, y - size * 0.6, size * 2.4 + 2, size * 1.2);
    context.clip();
    if (upper > 0) text(context, intText(upper), left, y + carry * size, size, color, "right");
    if (carry > 0) {
        text(context, intText(upper + 1), left, y + (carry - 1) * size, size, color, "right");
    }
    context.restore();
}

/** Horizontal heading strip with a centre reference. */
export function drawHeadingStrip(
    context: Context,
    centre: number,
    top: number,
    half: number,
    heading: number,
    bug: number
): void {
    const pixels = half / 28;
    context.save();
    context.beginPath();
    context.rect(centre - half, top, half * 2, 56);
    context.clip();
    context.fillStyle = COLOR.tape;
    context.fillRect(centre - half, top, half * 2, 56);
    stroke(context, COLOR.white, 2);
    for (let mark = Math.floor((heading - 30) / 5) * 5; mark <= heading + 30; mark += 5) {
        const x = centre + (mark - heading) * pixels;
        const major = mark % 10 === 0;
        line(context, x, top, x, top + (major ? 14 : 8));
        if (major) {
            const shown = (((mark % 360) + 360) % 360) / 10;
            text(context, intText(shown), x, top + 34, mark % 30 === 0 ? 30 : 23);
        }
    }
    const offset = ((((bug - heading) % 360) + 540) % 360) - 180;
    const x = centre + Math.max(-28, Math.min(28, offset)) * pixels;
    stroke(context, COLOR.cyan, 4);
    context.strokeRect(x - 7, top + 1, 14, 16);
    context.restore();
    stroke(context, COLOR.yellow, 4);
    line(context, centre, top - 16, centre, top + 16);
}
