/** Airbus A320 primary flight display. */
import type { CockpitUpdate } from "../../core/types";
import { drawBankScale, drawDeviations, drawDirector, drawHorizon, drawWarning } from "./attitude";
import type { FlightData } from "./flight-data";
import { box, COLOR, type Context, intText, line, stroke, tenthText, text } from "./kit";
import { glideSlopeArmed, lateralMode, localizerArmed, thrustMode, verticalMode } from "./modes";
import { drawAltitude, drawSpeed, drawVerticalSpeed } from "./pfd-parts";
import { drawHeadingStrip, type Tape } from "./tapes";

const ATTITUDE = { x: 362, y: 394, pixelsPerDegree: 8.4, radius: 184 };
const SPEED: Tape = {
    x: 34,
    width: 82,
    centre: 394,
    half: 214,
    pixelsPerUnit: 4.2,
    minor: 10,
    major: 20,
    ticks: "right",
    size: 30,
    background: COLOR.tape,
};
const ALTITUDE: Tape = {
    ...SPEED,
    x: 608,
    width: 84,
    pixelsPerUnit: 0.42,
    minor: 100,
    major: 500,
    size: 27,
};

/** Rounded attitude window: a circle cut off left and right. */
function clipSphere(context: Context) {
    context.beginPath();
    context.rect(ATTITUDE.x - 170, ATTITUDE.y - 222, 340, 444);
    context.clip();
    context.beginPath();
    context.arc(ATTITUDE.x, ATTITUDE.y, 228, 0, Math.PI * 2);
    context.clip();
}

function drawAnnunciator(context: Context, update: CockpitUpdate) {
    const { autoflight, spec } = update;
    stroke(context, COLOR.grey, 2);
    for (let column = 1; column < 5; column++) line(context, column * 160, 8, column * 160, 112);
    if (!spec.autoflight) return;
    text(context, thrustMode(update), 80, 30, 30, COLOR.green);
    text(context, verticalMode(autoflight, false), 240, 30, 30, COLOR.green);
    text(context, lateralMode(autoflight, false), 400, 30, 30, COLOR.green);
    if (glideSlopeArmed(autoflight)) text(context, "G/S", 240, 66, 28, COLOR.cyan);
    if (localizerArmed(autoflight)) text(context, "LOC", 400, 66, 28, COLOR.cyan);
    const approach = autoflight.approachArmed || autoflight.lateralMode === "localizer";
    if (approach) {
        text(context, "CAT 3", 560, 30, 28);
        text(context, autoflight.autopilot ? "DUAL" : "SINGLE", 560, 64, 28);
    }
    if (autoflight.autopilot) text(context, approach ? "AP1+2" : "AP1", 720, 30, 29);
    text(context, "1FD2", 720, 64, 29);
    if (autoflight.autothrottle) text(context, "A/THR", 720, 98, 29);
}

export function paintAirbusPfd(context: Context, update: CockpitUpdate, data: FlightData): void {
    const { state, controls, instruments, spec } = update;
    const { x, y } = ATTITUDE;
    context.save();
    clipSphere(context);
    drawHorizon(context, ATTITUDE, update);
    context.restore();
    drawBankScale(context, ATTITUDE, update, spec.flyByWire !== false);
    drawDirector(context, ATTITUDE, update, COLOR.green);

    // Fixed aircraft symbol: wing bars and centre square.
    for (let side = -1; side <= 1; side += 2) {
        box(context, x + side * 148 - 42, y - 6, 84, 12, COLOR.yellow);
        box(context, x + side * 112 - 6, y - 6, 12, 36, COLOR.yellow);
        context.fillStyle = COLOR.black;
        context.fillRect(x + side * 112 - 4, y - 4, 8, 8);
    }
    box(context, x - 7, y - 7, 14, 14, COLOR.yellow);

    if (state.onGround) {
        // Sidestick order cross and the limits of its travel.
        stroke(context, COLOR.white, 3);
        for (let sideX = -1; sideX <= 1; sideX += 2) {
            for (let sideY = -1; sideY <= 1; sideY += 2) {
                const cornerX = x + sideX * 92;
                const cornerY = y + sideY * 112;
                line(context, cornerX, cornerY, cornerX - sideX * 22, cornerY);
                line(context, cornerX, cornerY, cornerX, cornerY - sideY * 22);
            }
        }
        const crossX = x + controls.aileron * 80;
        const crossY = y - controls.elevator * 100;
        line(context, crossX - 16, crossY, crossX + 16, crossY);
        line(context, crossX, crossY - 16, crossX, crossY + 16);
    }

    if (data.radioFeet < 2500 && !state.onGround) {
        const feet = data.radioFeet > 50 ? Math.round(data.radioFeet / 10) * 10 : data.radioFeet;
        const color = data.radioFeet < 400 ? COLOR.amber : COLOR.green;
        text(context, intText(feet), x, y + 184, 40, color);
    }
    drawWarning(context, x, y - 130, data);

    drawSpeed(context, SPEED, update, data, "airbus");
    drawAltitude(context, ALTITUDE, update, data, "airbus");
    drawVerticalSpeed(context, 724, y, 190, update, "airbus");
    drawDeviations(context, update, x, 644, 556, y, COLOR.magenta);
    drawHeadingStrip(context, x, 702, 176, state.heading, instruments.headingBug);
    drawAnnunciator(context, update);

    if (state.mach > 0.5) {
        text(context, "M", 46, 640, 30, COLOR.green);
        text(context, padMach(state.mach), 62, 640, 30, COLOR.green, "left");
    }
    if (update.navigation.localizerValid) {
        const navigation = update.navigation;
        text(context, navigation.targetName, 14, 690, 24, COLOR.white, "left");
        text(context, tenthText(navigation.distance), 14, 722, 26, COLOR.green, "left");
        text(context, "NM", 90, 722, 22, COLOR.cyan, "left");
    }
    text(context, "QNH", 608, 640, 26, COLOR.white, "left");
    const pressure = intText(instruments.altimeterSetting * 33.8639);
    text(context, pressure, 672, 640, 28, COLOR.cyan, "left");
}

const machLabels = new Map<number, string>();

export function padMach(mach: number): string {
    const hundredths = Math.round(mach * 100);
    let label = machLabels.get(hundredths);
    if (!label) {
        label = `.${String(hundredths).padStart(2, "0")}`;
        machLabels.set(hundredths, label);
    }
    return label;
}
