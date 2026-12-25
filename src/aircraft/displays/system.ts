/** System page: flight controls, spoilers, gear and brakes, fuel and trim. */
import type { CockpitUpdate } from "../../core/types";
import { KILOGRAMS_PER_GALLON, POUNDS_PER_GALLON } from "./flight-data";
import { drawGear } from "./gauges";
import { box, COLOR, type Context, intText, line, polygon, stroke, tenthText, text } from "./kit";
import type { DisplayStyle } from "./types";

const POINTER_RIGHT = [0, 0, -18, -11, -18, 11];
const POINTER_LEFT = [0, 0, 18, -11, 18, 11];
/** Surface travel in radians that fills a scale. */
const TRAVEL = 0.45;

const clamp = (value: number) => Math.max(-1, Math.min(1, value));

/** Vertical surface scale; positive deflection points down (trailing edge down). */
function surface(context: Context, x: number, y: number, deflection: number, side: 1 | -1) {
    stroke(context, COLOR.white, 3);
    line(context, x, y - 74, x, y + 74);
    line(context, x - 8, y - 74, x + 8, y - 74);
    line(context, x - 8, y, x + 8, y);
    line(context, x - 8, y + 74, x + 8, y + 74);
    context.fillStyle = COLOR.green;
    const offset = clamp(deflection / TRAVEL) * 74;
    polygon(context, x - side * 4, y + offset, side === 1 ? POINTER_RIGHT : POINTER_LEFT);
    context.fill();
}

export function createSystemPainter(style: DisplayStyle) {
    const airbus = style === "airbus";
    const panels = airbus ? 5 : 6;
    const perGallon = style === "proline" ? POUNDS_PER_GALLON : KILOGRAMS_PER_GALLON;
    const unit = style === "proline" ? "FUEL  LBS" : "FUEL  KG";
    const title = airbus ? "F/CTL" : "STATUS / FLT CTL";

    return (context: Context, update: CockpitUpdate): void => {
        const { state, controls } = update;
        const { aileron, elevator, rudder } = state.surfaces;
        text(context, title, 24, 34, 34, COLOR.white, "left");
        stroke(context, COLOR.grey, 2);
        line(context, 24, 58, 24 + (airbus ? 96 : 250), 58);

        // Spoilers: one panel row per wing, raised when extended.
        text(context, "SPD BRK", 400, 74, 28);
        const raised = state.spoilerPosition > 0.02;
        for (let side = -1; side <= 1; side += 2) {
            for (let i = 0; i < panels; i++) {
                const x = 400 + side * (62 + i * (290 / panels));
                const y = 104 + i * 6;
                stroke(context, COLOR.green, 4);
                line(context, x - 16, y + 18, x + 16, y + 18);
                if (raised) {
                    context.fillStyle = COLOR.green;
                    const lift = state.spoilerPosition * 36;
                    context.fillRect(x - 5, y + 16 - lift, 10, lift);
                }
            }
        }
        text(context, "L AIL", 82, 190, 26);
        text(context, "R AIL", 718, 190, 26);
        surface(context, 82, 290, aileron, 1);
        surface(context, 718, 290, -aileron, -1);
        text(context, "L ELEV", 216, 440, 26);
        text(context, "R ELEV", 584, 440, 26);
        surface(context, 216, 540, elevator, 1);
        surface(context, 584, 540, elevator, -1);

        text(context, "RUD", 400, 466, 26);
        stroke(context, COLOR.white, 3);
        context.beginPath();
        context.arc(400, 500, 100, Math.PI * 0.28, Math.PI * 0.72);
        context.stroke();
        // Trailing edge left is positive, so the pointer swings to the left.
        const angle = Math.PI / 2 + clamp(rudder / TRAVEL) * Math.PI * 0.22;
        stroke(context, COLOR.green, 6);
        line(context, 400, 500, 400 + Math.cos(angle) * 108, 500 + Math.sin(angle) * 108);

        text(context, "PITCH TRIM", 400, 366, 28);
        const trim = controls.elevatorTrim;
        const direction = trim < -0.005 ? "DN" : "UP";
        text(context, tenthText(Math.abs(trim) * (airbus ? 13.5 : 10)), 396, 406, 36, COLOR.green);
        text(context, direction, 448, 406, 26, COLOR.green, "left");

        text(context, "GEAR", 400, 186, 28);
        drawGear(context, state.gearPosition, 400, 250, 110);
        for (let i = 0; i < 2; i++) {
            const x = i === 0 ? 290 : 510;
            const brake = Math.max(
                i === 0 ? controls.brakeLeft : controls.brakeRight,
                controls.parkingBrake ? 1 : 0
            );
            box(context, x - 40, 298, 80, 16, COLOR.grey);
            context.fillStyle = brake > 0.8 ? COLOR.amber : COLOR.green;
            context.fillRect(x - 40, 298, 80 * brake, 16);
        }
        text(context, "BRAKES", 400, 307, 24);

        stroke(context, COLOR.grey, 2);
        line(context, 24, 646, 776, 646);
        const left = state.fuelLeft * perGallon;
        const right = state.fuelRight * perGallon;
        text(context, unit, 400, 678, 28, COLOR.cyan);
        for (let i = 0; i < 2; i++) {
            const x = i === 0 ? 200 : 600;
            box(context, x - 110, 700, 220, 60, COLOR.white);
            const amount = i === 0 ? left : right;
            text(context, intText(Math.round(amount / 10) * 10), x, 732, 38, COLOR.green);
            text(context, i === 0 ? "L TANK" : "R TANK", x, 680, 24);
        }
        text(context, intText(Math.round((left + right) / 10) * 10), 400, 732, 30);
    };
}
