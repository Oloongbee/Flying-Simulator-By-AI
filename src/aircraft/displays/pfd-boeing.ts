/** Boeing 747-400 primary flight display. */
import type { CockpitUpdate } from "../../core/types";
import { drawBankScale, drawDeviations, drawDirector, drawHorizon, drawWarning } from "./attitude";
import type { FlightData } from "./flight-data";
import { box, COLOR, type Context, intText, line, polygon, stroke, tenthText, text } from "./kit";
import { glideSlopeArmed, lateralMode, localizerArmed, thrustMode, verticalMode } from "./modes";
import { padMach } from "./pfd-airbus";
import { drawAltitude, drawSpeed, drawVerticalSpeed } from "./pfd-parts";
import { compassArc } from "./rose";
import type { Tape } from "./tapes";

const ATTITUDE = { x: 368, y: 370, pixelsPerDegree: 8, radius: 176 };
const SPEED: Tape = {
    x: 30,
    width: 90,
    centre: 370,
    half: 232,
    pixelsPerUnit: 4.4,
    minor: 10,
    major: 20,
    ticks: "right",
    size: 28,
    background: COLOR.tape,
};
const ALTITUDE: Tape = {
    ...SPEED,
    x: 606,
    width: 88,
    pixelsPerUnit: 0.46,
    minor: 100,
    major: 200,
    ticks: "left",
    size: 26,
};
const WING = [0, -6, 76, -6, 76, 30, 64, 30, 64, 6, 0, 6];
const WING_MIRRORED = [0, -6, -76, -6, -76, 30, -64, 30, -64, 6, 0, 6];
let arc: ((context: Context, heading: number, bug: number, track: number) => void) | null = null;

function drawAnnunciator(context: Context, update: CockpitUpdate) {
    const { autoflight, spec } = update;
    context.fillStyle = COLOR.panel;
    context.fillRect(146, 14, 444, 68);
    stroke(context, COLOR.white, 2);
    line(context, 294, 16, 294, 80);
    line(context, 442, 16, 442, 80);
    if (!spec.autoflight) return;
    text(context, thrustMode(update), 220, 34, 30, COLOR.green);
    text(context, lateralMode(autoflight, true), 368, 34, 30, COLOR.green);
    text(context, verticalMode(autoflight, true), 516, 34, 30, COLOR.green);
    if (localizerArmed(autoflight)) text(context, "LOC", 368, 64, 24);
    if (glideSlopeArmed(autoflight)) text(context, "G/S", 516, 64, 24);
    const mode = autoflight.autopilot ? "CMD" : "FD";
    text(context, mode, ATTITUDE.x, 112, 34, COLOR.green);
}

export function paintBoeingPfd(context: Context, update: CockpitUpdate, data: FlightData): void {
    const { state, instruments, navigation } = update;
    const { x, y } = ATTITUDE;
    context.save();
    context.beginPath();
    context.roundRect(x - 182, y - 214, 364, 428, 56);
    context.clip();
    drawHorizon(context, ATTITUDE, update);
    context.restore();
    drawBankScale(context, ATTITUDE, update, false);
    drawDirector(context, ATTITUDE, update, COLOR.magenta);
    context.fillStyle = COLOR.black;
    stroke(context, COLOR.white, 3);
    polygon(context, x - 160, y, WING);
    context.fill();
    context.stroke();
    polygon(context, x + 160, y, WING_MIRRORED);
    context.fill();
    context.stroke();
    box(context, x - 7, y - 7, 14, 14, COLOR.white);

    if (data.radioFeet < 2500 && !state.onGround) {
        box(context, x - 52, y + 150, 104, 44, COLOR.black);
        const step = data.radioFeet > 100 ? 10 : 2;
        const feet = Math.round(data.radioFeet / step) * step;
        text(context, intText(feet), x, y + 173, 36);
    }
    drawWarning(context, x, y - 122, data);

    drawSpeed(context, SPEED, update, data, "boeing");
    drawAltitude(context, ALTITUDE, update, data, "boeing");
    drawVerticalSpeed(context, 724, y, 170, update, "boeing");
    drawDeviations(context, update, x, 604, 570, y, COLOR.magenta);
    drawAnnunciator(context, update);

    arc ??= compassArc(x, 912, 270, 34);
    context.save();
    context.beginPath();
    context.rect(x - 236, 624, 472, 176);
    context.clip();
    arc(context, state.heading, instruments.headingBug, state.track);
    context.restore();

    if (state.mach > 0.4) text(context, padMach(state.mach), 76, 634, 34);
    else {
        text(context, "GS", 34, 634, 24, COLOR.white, "left");
        text(context, intText(state.groundSpeed), 72, 634, 32, COLOR.white, "left");
    }
    text(context, tenthText(instruments.altimeterSetting), 648, 634, 30, COLOR.green);
    text(context, "IN", 704, 636, 22, COLOR.green);
    if (navigation.localizerValid) {
        text(context, navigation.targetName, 146, 108, 24, COLOR.white, "left");
        text(context, "DME", 146, 136, 22, COLOR.white, "left");
        text(context, tenthText(navigation.distance), 198, 136, 24, COLOR.white, "left");
    }
}
