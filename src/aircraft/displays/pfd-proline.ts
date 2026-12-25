/** Collins Pro Line 21 primary flight display: attitude and tapes above, HSI below. */
import type { CockpitUpdate } from "../../core/types";
import { drawBankScale, drawDeviations, drawDirector, drawHorizon, drawWarning } from "./attitude";
import type { FlightData } from "./flight-data";
import {
    box,
    COLOR,
    type Context,
    intText,
    line,
    padText,
    polygon,
    stroke,
    tenthText,
    text,
} from "./kit";
import { glideSlopeArmed, lateralMode, localizerArmed, verticalMode } from "./modes";
import { drawAltitude, drawSpeed, drawVerticalSpeed } from "./pfd-parts";
import { drawHeadingBug, drawRose, roseLayer } from "./rose";
import type { Tape } from "./tapes";

const ATTITUDE = { x: 374, y: 306, pixelsPerDegree: 8, radius: 168 };
const SPEED: Tape = {
    x: 30,
    width: 90,
    centre: 306,
    half: 188,
    pixelsPerUnit: 4,
    minor: 10,
    major: 20,
    ticks: "right",
    size: 28,
    background: "rgba(20,24,32,0.45)",
};
const ALTITUDE: Tape = {
    ...SPEED,
    x: 604,
    width: 90,
    pixelsPerUnit: 0.42,
    minor: 100,
    major: 500,
    ticks: "left",
    size: 26,
};
const HSI = { x: 400, y: 774, radius: 184 };
const POINTER = [0, -172, -16, -140, -5, -140, -5, -96, 5, -96, 5, -140, 16, -140];
const TAIL = [-4, 96, 4, 96, 4, 172, -4, 172];
let rose: HTMLCanvasElement | null = null;

function drawSituation(context: Context, update: CockpitUpdate) {
    const { state, instruments, navigation } = update;
    const { x, y, radius } = HSI;
    rose ??= roseLayer(radius, 30);
    drawRose(context, rose, x, y, state.heading);
    drawHeadingBug(context, x, y, radius, instruments.headingBug - state.heading, COLOR.cyan);
    const color = navigation.localizerValid ? COLOR.green : COLOR.magenta;
    context.save();
    context.translate(x, y);
    context.rotate(((instruments.course - state.heading) * Math.PI) / 180);
    stroke(context, color, 3.5);
    polygon(context, 0, 0, POINTER);
    context.stroke();
    polygon(context, 0, 0, TAIL);
    context.stroke();
    stroke(context, COLOR.white, 2);
    for (let dot = -2; dot <= 2; dot++) {
        if (dot === 0) continue;
        context.beginPath();
        context.arc(dot * 44, 0, 6, 0, Math.PI * 2);
        context.stroke();
    }
    if (navigation.localizerValid) {
        context.fillStyle = color;
        context.fillRect(navigation.localizerDeflection * 88 - 4, -92, 8, 184);
    }
    context.restore();
    stroke(context, COLOR.white, 3);
    line(context, x, y - 22, x, y + 22);
    line(context, x - 22, y - 4, x + 22, y - 4);
    line(context, x - 10, y + 18, x + 10, y + 18);
    line(context, x, y - radius - 2, x, y - radius - 16);

    box(context, x - 46, y - radius - 50, 92, 36, COLOR.white);
    text(context, padText(state.heading % 360 || 360, 3), x, y - radius - 31, 32);
    text(context, "HDG", 28, 600, 22, COLOR.white, "left");
    text(context, padText(instruments.headingBug, 3), 28, 628, 32, COLOR.cyan, "left");
    text(context, "CRS", 28, 670, 22, COLOR.white, "left");
    text(context, padText(instruments.course, 3), 28, 698, 32, color, "left");
    text(context, navigation.localizerValid ? "LOC1" : "FMS1", 772, 600, 28, color, "right");
    text(context, navigation.targetName, 772, 634, 24, COLOR.white, "right");
    text(context, tenthText(navigation.distance), 728, 666, 30, COLOR.white, "right");
    text(context, "NM", 772, 668, 22, COLOR.white, "right");
    text(context, "GS", 28, 962, 22, COLOR.white, "left");
    text(context, intText(state.groundSpeed), 64, 962, 30, COLOR.green, "left");
    text(context, "TAS", 690, 962, 22, COLOR.white, "left");
    text(context, intText(state.trueAirspeed), 738, 962, 30, COLOR.green, "left");
}

function drawAnnunciator(context: Context, update: CockpitUpdate) {
    const { autoflight } = update;
    stroke(context, COLOR.grey, 2);
    line(context, 400, 8, 400, 68);
    text(context, lateralMode(autoflight, false), 330, 26, 28, COLOR.green);
    text(context, verticalMode(autoflight, false), 470, 26, 28, COLOR.green);
    if (localizerArmed(autoflight)) text(context, "LOC", 330, 56, 24);
    if (glideSlopeArmed(autoflight)) text(context, "GS", 470, 56, 24);
    if (autoflight.autopilot) text(context, "AP", 210, 26, 30, COLOR.green);
    if (autoflight.autothrottle) text(context, "A/T", 590, 26, 28, COLOR.green);
}

export function paintProlinePfd(context: Context, update: CockpitUpdate, data: FlightData): void {
    const { state, instruments, navigation } = update;
    const { x, y } = ATTITUDE;
    context.save();
    context.beginPath();
    context.rect(0, 74, 800, 466);
    context.clip();
    drawHorizon(context, ATTITUDE, update);
    context.restore();
    drawBankScale(context, ATTITUDE, update, false);
    drawDirector(context, ATTITUDE, update, COLOR.magenta);
    stroke(context, COLOR.yellow, 7);
    for (let side = -1; side <= 1; side += 2) {
        line(context, x + side * 160, y, x + side * 92, y);
        line(context, x + side * 92, y, x + side * 92, y + 22);
    }
    box(context, x - 6, y - 6, 12, 12, COLOR.yellow);
    if (data.radioFeet < 2500 && !state.onGround) {
        box(context, x - 48, 478, 96, 40, COLOR.black);
        text(context, intText(Math.round(data.radioFeet / 10) * 10), x, 499, 32, COLOR.green);
    }
    drawWarning(context, x, y - 110, data);
    drawSpeed(context, SPEED, update, data, "proline");
    drawAltitude(context, ALTITUDE, update, data, "proline");
    drawVerticalSpeed(context, 724, y, 160, update, "proline");
    drawDeviations(context, update, x, 448, 560, y, COLOR.green);
    text(context, tenthText(instruments.altimeterSetting), 650, 524, 28, COLOR.cyan);
    text(context, "IN", 704, 526, 22, COLOR.cyan);
    if (navigation.glideSlopeValid) text(context, "G", 560, y - 150, 24, COLOR.green);
    drawAnnunciator(context, update);
    drawSituation(context, update);
}
