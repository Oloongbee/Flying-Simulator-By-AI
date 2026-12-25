/** Artificial horizon: sky, ground, pitch ladder, bank scale and flight director. */
import type { CockpitUpdate } from "../../core/types";
import type { FlightData } from "./flight-data";
import { COLOR, type Context, intText, line, polygon, stroke, text } from "./kit";

export interface AttitudeFrame {
    x: number;
    y: number;
    pixelsPerDegree: number;
    /** Radius of the bank scale. */
    radius: number;
}

const SKY_POINTER = [0, 0, -12, 20, 12, 20];
const FIXED_POINTER = [0, 0, -12, -20, 12, -20];
const BANK_MARKS = [-60, -45, -30, -20, -10, 10, 20, 30, 45, 60];
const radians = Math.PI / 180;

/** Fills the current clip region with horizon and pitch ladder. */
export function drawHorizon(context: Context, frame: AttitudeFrame, update: CockpitUpdate): void {
    const { pitch, bank } = update.state;
    const { x, y, pixelsPerDegree } = frame;
    context.save();
    context.translate(x, y);
    context.rotate(-bank * radians);
    context.translate(0, pitch * pixelsPerDegree);
    context.fillStyle = COLOR.sky;
    context.fillRect(-1400, -2800, 2800, 2800);
    context.fillStyle = COLOR.ground;
    context.fillRect(-1400, 0, 2800, 2800);
    stroke(context, COLOR.white, 3);
    line(context, -1000, 0, 1000, 0);
    // Only the ladder rungs near the aircraft reference, so none reaches the bank scale.
    const first = Math.ceil((pitch - 17) / 2.5) * 2.5;
    for (let mark = first; mark <= pitch + 17; mark += 2.5) {
        if (mark === 0 || Math.abs(mark) > 80) continue;
        const rung = -mark * pixelsPerDegree;
        const size = mark % 10 === 0 ? 70 : mark % 5 === 0 ? 38 : 18;
        line(context, -size, rung, size, rung);
        if (mark % 10 === 0) {
            const label = intText(Math.abs(mark));
            text(context, label, -size - 22, rung, 24);
            text(context, label, size + 22, rung, 24);
        }
    }
    context.restore();
}

/** Fixed bank scale plus the pointer that follows the sky, with the sideslip index below it. */
export function drawBankScale(
    context: Context,
    frame: AttitudeFrame,
    update: CockpitUpdate,
    protection: boolean
): void {
    const { x, y, radius } = frame;
    const { bank, lateralAcceleration, onGround } = update.state;
    context.save();
    context.translate(x, y);
    stroke(context, COLOR.white, 3);
    context.beginPath();
    context.arc(0, 0, radius, -120 * radians, -60 * radians);
    context.stroke();
    for (let i = 0; i < BANK_MARKS.length; i++) {
        const mark = BANK_MARKS[i];
        const major = Math.abs(mark) === 30 || Math.abs(mark) === 60;
        context.save();
        context.rotate(mark * radians);
        line(context, 0, -radius, 0, -radius - (major ? 20 : 11));
        context.restore();
    }
    context.fillStyle = COLOR.yellow;
    polygon(context, 0, -radius, FIXED_POINTER);
    context.fill();
    if (protection) {
        stroke(context, COLOR.green, 3);
        for (let side = -1; side <= 1; side += 2) {
            context.save();
            context.rotate(side * 67 * radians);
            line(context, -5, -radius + 4, -5, -radius - 16);
            line(context, 5, -radius + 4, 5, -radius - 16);
            context.restore();
        }
    }
    context.rotate(-bank * radians);
    stroke(context, COLOR.yellow, 3);
    polygon(context, 0, -radius + 2, SKY_POINTER);
    context.stroke();
    const slip = onGround ? 0 : Math.max(-30, Math.min(30, lateralAcceleration * 150));
    context.strokeRect(slip - 14, -radius + 26, 28, 7);
    context.restore();
}

export const directorShown = (update: CockpitUpdate): boolean =>
    update.spec.autoflight &&
    (update.autoflight.autopilot || update.autoflight.approachArmed) &&
    !update.state.onGround;

export function drawDirector(
    context: Context,
    frame: AttitudeFrame,
    update: CockpitUpdate,
    color: string
): void {
    if (!directorShown(update)) return;
    const { directorPitch, directorBank } = update.autoflight;
    const { pitch, bank } = update.state;
    const clamp = (value: number) => Math.max(-110, Math.min(110, value));
    const y = frame.y - clamp((directorPitch - pitch) * frame.pixelsPerDegree);
    const x = frame.x + clamp((directorBank - bank) * 4);
    stroke(context, color, 6);
    line(context, frame.x - 110, y, frame.x + 110, y);
    line(context, x, frame.y - 110, x, frame.y + 110);
}

/** Stall or overspeed caption on a dark plate over the horizon. */
export function drawWarning(context: Context, x: number, y: number, data: FlightData): void {
    if (!data.stall && !data.overspeed) return;
    context.fillStyle = COLOR.black;
    context.fillRect(x - 96, y - 22, 192, 44);
    text(context, data.stall ? "STALL" : "OVERSPEED", x, y + 1, 36, COLOR.red);
}

const DIAMOND = [0, -13, 9, 0, 0, 13, -9, 0];
const DIAMOND_FLAT = [-13, 0, 0, -9, 13, 0, 0, 9];

/** Localizer (below) and glide slope (right) scales with diamonds. */
export function drawDeviations(
    context: Context,
    update: CockpitUpdate,
    lateralX: number,
    lateralY: number,
    verticalX: number,
    verticalY: number,
    color: string
): void {
    const navigation = update.navigation;
    stroke(context, COLOR.white, 2.5);
    if (navigation.localizerValid) {
        for (let dot = -2; dot <= 2; dot++) {
            if (dot === 0) continue;
            context.beginPath();
            context.arc(lateralX + dot * 55, lateralY, 6, 0, Math.PI * 2);
            context.stroke();
        }
        stroke(context, COLOR.yellow, 4);
        line(context, lateralX, lateralY - 14, lateralX, lateralY + 14);
        context.fillStyle = color;
        polygon(context, lateralX + navigation.localizerDeflection * 110, lateralY, DIAMOND_FLAT);
        context.fill();
    }
    if (navigation.glideSlopeValid) {
        stroke(context, COLOR.white, 2.5);
        for (let dot = -2; dot <= 2; dot++) {
            if (dot === 0) continue;
            context.beginPath();
            context.arc(verticalX, verticalY + dot * 62, 6, 0, Math.PI * 2);
            context.stroke();
        }
        stroke(context, COLOR.yellow, 4);
        line(context, verticalX - 14, verticalY, verticalX + 14, verticalY);
        context.fillStyle = color;
        polygon(context, verticalX, verticalY - navigation.glideSlopeDeflection * 124, DIAMOND);
        context.fill();
    }
}
