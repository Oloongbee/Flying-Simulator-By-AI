/** Integrated standby instrument: attitude between a speed and an altitude tape. */
import type { CockpitUpdate } from "../../core/types";
import { drawBankScale, drawHorizon } from "./attitude";
import type { FlightData } from "./flight-data";
import { box, COLOR, type Context, line, stroke, tenthText, text } from "./kit";
import { drawReadout, drawTape, type Tape } from "./tapes";
import type { DisplayStyle } from "./types";

const ATTITUDE = { x: 256, y: 256, pixelsPerDegree: 6.4, radius: 150 };
const SPEED: Tape = {
    x: 6,
    width: 92,
    centre: 256,
    half: 190,
    pixelsPerUnit: 3.4,
    minor: 10,
    major: 20,
    ticks: "right",
    size: 30,
    background: "rgba(10,14,20,0.7)",
};
const ALTITUDE: Tape = {
    ...SPEED,
    x: 394,
    width: 112,
    pixelsPerUnit: 0.34,
    minor: 100,
    major: 500,
    ticks: "left",
    size: 26,
};

export function createStandbyPainter(style: DisplayStyle) {
    return (context: Context, update: CockpitUpdate, data: FlightData): void => {
        drawHorizon(context, ATTITUDE, update);
        drawBankScale(context, ATTITUDE, update, false);
        stroke(context, COLOR.yellow, 7);
        line(context, 130, 256, 208, 256);
        line(context, 304, 256, 382, 256);
        box(context, 250, 250, 12, 12, COLOR.yellow);
        drawTape(context, SPEED, Math.max(40, update.state.indicatedAirspeed), 30);
        context.restore();
        drawTape(context, ALTITUDE, data.altitudeFeet, -1000);
        context.restore();
        box(context, 2, 228, 86, 56, COLOR.yellow);
        drawReadout(context, update.state.indicatedAirspeed, 74, 256, 40, 1, COLOR.white);
        box(context, 390, 228, 120, 56, COLOR.yellow);
        drawReadout(context, data.altitudeFeet, 500, 256, 34, 20, COLOR.white);
        context.fillStyle = COLOR.black;
        context.fillRect(0, 456, 512, 56);
        const setting = update.instruments.altimeterSetting;
        const metric = style === "airbus";
        text(context, metric ? "QNH" : "IN HG", 196, 486, 24, COLOR.white, "center");
        const value = metric ? tenthText(setting * 33.8639) : tenthText(setting);
        text(context, value, 300, 486, 32, COLOR.cyan);
    };
}
