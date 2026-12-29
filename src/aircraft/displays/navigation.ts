/** Navigation display: moving map, runways, compass arc or rose, wind and target data. */
import type { CockpitUpdate } from "../../core/types";
import { type FlightData, METRES_PER_NM } from "./flight-data";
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
import { drawHeadingBug, drawRose, roseLayer } from "./rose";
import type { DisplayOptions } from "./types";

interface Layout {
    width: number;
    height: number;
    /** Aircraft position on screen and radius of the compass. */
    x: number;
    y: number;
    radius: number;
    /** Half angle of the visible arc; 180 is a full rose. */
    halfAngle: number;
}

const RANGES = [5, 10, 20, 40];
const DASHED = [14, 12];
const SOLID: number[] = [];
const AIRBUS_PLANE = [-3, -30, 3, -30, 3, -8, 30, -2, 30, 4, 3, 4, 3, 24, 13, 30, -13, 30];
const AIRBUS_PLANE_LEFT = [-3, 24, -3, 4, -30, 4, -30, -2, -3, -8];
const PLANE = [...AIRBUS_PLANE, ...AIRBUS_PLANE_LEFT];
const TRIANGLE = [0, -28, 20, 26, -20, 26];
const radians = Math.PI / 180;

export function createNavigationPainter(options: DisplayOptions) {
    const { style, mapCanvas, mapExtent } = options;
    const layout: Layout =
        style === "proline"
            ? { width: 800, height: 1000, x: 400, y: 540, radius: 350, halfAngle: 180 }
            : { width: 800, height: 800, x: 400, y: 640, radius: 470, halfAngle: 58 };
    const { x, y, radius, halfAngle } = layout;
    const full = halfAngle === 180;
    const rose = roseLayer(radius, full ? 34 : 32);
    const accent = style === "airbus" ? COLOR.cyan : COLOR.magenta;

    function clipMap(context: Context) {
        context.beginPath();
        if (full) {
            context.arc(x, y, radius, 0, Math.PI * 2);
        } else {
            context.moveTo(x, y + 60);
            context.lineTo(x - 90, y + 60);
            context.arc(x, y, radius, (-90 - halfAngle) * radians, (-90 + halfAngle) * radians);
            context.lineTo(x + 90, y + 60);
            context.closePath();
        }
        context.clip();
    }

    /** Map picture and runways in world coordinates, rotated heading-up. */
    function drawGround(context: Context, update: CockpitUpdate, pixelsPerMetre: number) {
        const { state, airports } = update;
        context.save();
        context.translate(x, y);
        context.rotate(-state.heading * radians);
        context.scale(pixelsPerMetre, pixelsPerMetre);
        context.translate(-state.position.x, -state.position.z);
        context.globalAlpha = 0.34;
        context.drawImage(mapCanvas, -mapExtent / 2, -mapExtent / 2, mapExtent, mapExtent);
        context.globalAlpha = 1;
        const pixel = 1 / pixelsPerMetre;
        for (let i = 0; i < airports.length; i++) {
            const [first, second] = airports[i].ends;
            const east = second.threshold.x - first.threshold.x;
            const south = second.threshold.z - first.threshold.z;
            const reach = (6 * METRES_PER_NM) / Math.max(1, Math.hypot(east, south));
            stroke(context, COLOR.white, 2 * pixel);
            DASHED[0] = 14 * pixel;
            DASHED[1] = 12 * pixel;
            context.setLineDash(DASHED);
            line(
                context,
                first.threshold.x - east * reach,
                first.threshold.z - south * reach,
                first.threshold.x,
                first.threshold.z
            );
            line(
                context,
                second.threshold.x,
                second.threshold.z,
                second.threshold.x + east * reach,
                second.threshold.z + south * reach
            );
            context.setLineDash(SOLID);
            stroke(context, COLOR.white, Math.max(airports[i].runwayWidth, 8 * pixel));
            line(
                context,
                first.threshold.x,
                first.threshold.z,
                second.threshold.x,
                second.threshold.z
            );
            stroke(context, COLOR.black, Math.max(airports[i].runwayWidth * 0.4, 3 * pixel));
            line(
                context,
                first.threshold.x,
                first.threshold.z,
                second.threshold.x,
                second.threshold.z
            );
        }
        if (update.route) {
            stroke(context, COLOR.magenta, 5 * pixel);
            context.beginPath();
            for (const point of update.route) context.lineTo(point.east, point.south);
            context.stroke();
        }
        context.restore();
        // Names stay upright.
        const cosine = Math.cos(state.heading * radians);
        const sine = Math.sin(state.heading * radians);
        for (let i = 0; i < airports.length; i++) {
            const centre = airports[i].center;
            const east = (centre.x - state.position.x) * pixelsPerMetre;
            const south = (centre.z - state.position.z) * pixelsPerMetre;
            const screenX = x + east * cosine + south * sine;
            const screenY = y - east * sine + south * cosine;
            text(context, airports[i].id, screenX + 18, screenY, 24, COLOR.cyan, "left");
        }
    }

    function drawData(context: Context, update: CockpitUpdate, data: FlightData, range: number) {
        const { state, navigation } = update;
        text(context, "GS", 14, 28, 24, COLOR.white, "left");
        text(context, intText(state.groundSpeed), 100, 28, 34, COLOR.green, "right");
        text(context, "TAS", 116, 28, 24, COLOR.white, "left");
        text(context, intText(state.trueAirspeed), 212, 28, 34, COLOR.green, "right");
        if (data.windSpeed > 2) {
            text(context, padText(data.windFrom, 3), 14, 66, 28, COLOR.white, "left");
            text(context, "°/", 58, 66, 28, COLOR.white, "left");
            text(context, intText(data.windSpeed), 86, 66, 28, COLOR.white, "left");
            context.save();
            context.translate(38, 112);
            context.rotate((data.windFrom + 180 - state.heading) * radians);
            stroke(context, COLOR.white, 3);
            line(context, 0, 24, 0, -24);
            line(context, -9, -12, 0, -24);
            line(context, 9, -12, 0, -24);
            context.restore();
        } else {
            text(context, "---°/---", 14, 66, 28, COLOR.white, "left");
        }
        text(context, navigation.targetName, 786, 28, 28, COLOR.white, "right");
        text(context, padText(navigation.bearing, 3), 750, 64, 28, COLOR.green, "right");
        text(context, "°", 764, 64, 28, COLOR.green, "right");
        text(context, tenthText(navigation.distance), 742, 98, 30, COLOR.green, "right");
        text(context, "NM", 786, 100, 22, accent, "right");
        const bottom = layout.height - 28;
        text(context, "RNG", 14, bottom, 24, COLOR.white, "left");
        text(context, intText(range), 66, bottom, 32, accent, "left");
        if (navigation.localizerValid) {
            const centreY = layout.height - 44;
            text(context, "LOC", 564, centreY, 24, COLOR.magenta);
            stroke(context, COLOR.white, 2);
            for (let dot = -2; dot <= 2; dot++) {
                context.beginPath();
                context.arc(670 + dot * 40, centreY, dot === 0 ? 2 : 6, 0, Math.PI * 2);
                context.stroke();
            }
            context.fillStyle = COLOR.magenta;
            context.fillRect(666 + navigation.localizerDeflection * 80, centreY - 18, 8, 36);
        }
    }

    return (context: Context, update: CockpitUpdate, data: FlightData): void => {
        const { state, navigation, instruments } = update;
        let range = RANGES[RANGES.length - 1];
        for (let i = RANGES.length - 1; i >= 0; i--) {
            if (navigation.distance * 1.1 <= RANGES[i]) range = RANGES[i];
        }
        const reach = full ? radius * 0.9 : radius - 30;
        context.save();
        clipMap(context);
        drawGround(context, update, reach / (range * METRES_PER_NM));
        context.restore();

        stroke(context, COLOR.grey, 2);
        for (let part = 1; part <= 2; part++) {
            const ring = (reach * part) / 2;
            const limit = full ? 180 : halfAngle;
            context.beginPath();
            context.arc(x, y, ring, (-90 - limit) * radians, (-90 + limit) * radians);
            context.stroke();
            const angle = -(full ? 55 : 46) * radians;
            const labelX = x + Math.sin(angle) * ring;
            const labelY = y - Math.cos(angle) * ring;
            const value = (range * part) / 2;
            const label = value % 1 === 0 ? intText(value) : tenthText(value);
            box(context, labelX - 22, labelY - 14, 44, 28, COLOR.black, COLOR.black);
            text(context, label, labelX, labelY, 24, accent);
        }

        context.save();
        if (!full) {
            context.beginPath();
            context.rect(0, 0, 800, y);
            context.moveTo(x, y);
            context.arc(x, y, radius + 40, (-90 - 61) * radians, (-90 + 61) * radians);
            context.closePath();
            context.clip();
        }
        drawRose(context, rose, x, y, state.heading);
        drawHeadingBug(context, x, y, radius, instruments.headingBug - state.heading, accent);
        context.translate(x, y);
        context.rotate((state.track - state.heading) * radians);
        stroke(context, style === "airbus" ? COLOR.green : COLOR.white, 3);
        line(context, 0, -34, 0, -radius);
        line(context, -9, -radius + 26, 9, -radius + 26);
        context.restore();

        // Lubber line and aircraft symbol.
        stroke(context, COLOR.yellow, 5);
        line(context, x, y - radius - 20, x, y - radius + 18);
        if (style === "airbus") {
            context.fillStyle = COLOR.yellow;
            polygon(context, x, y, PLANE);
            context.fill();
        } else {
            stroke(context, COLOR.white, 3.5);
            polygon(context, x, y, TRIANGLE);
            context.stroke();
        }
        if (style === "boeing") {
            const top = y - radius - 66;
            box(context, x - 46, top, 92, 40, COLOR.white);
            text(context, padText(state.heading % 360 || 360, 3), x, top + 21, 34);
            text(context, "HDG", x - 78, top + 21, 24, COLOR.green);
            text(context, "MAG", x + 78, top + 21, 24, COLOR.green);
        }
        drawData(context, update, data, range);
    };
}
