/** Pre-rendered compass rose, drawn rotated, plus heading bug and track mark. */
import { COLOR, type Context, intText, layer, line, stroke, text } from "./kit";

const radians = Math.PI / 180;
const LABELS = ["N", "3", "6", "E", "12", "15", "S", "21", "24", "W", "30", "33"];

export function roseLayer(radius: number, size: number): HTMLCanvasElement {
    const side = radius * 2 + 8;
    return layer(side, side, (context) => {
        context.translate(side / 2, side / 2);
        stroke(context, COLOR.white, 2.5);
        context.beginPath();
        context.arc(0, 0, radius, 0, Math.PI * 2);
        context.stroke();
        for (let degrees = 0; degrees < 360; degrees += 5) {
            context.save();
            context.rotate(degrees * radians);
            line(context, 0, -radius, 0, -radius + (degrees % 10 === 0 ? 16 : 9));
            if (degrees % 30 === 0) {
                text(context, LABELS[degrees / 30], 0, -radius + 18 + size / 2, size);
            } else if (degrees % 10 === 0 && radius > 300) {
                text(context, intText(degrees / 10), 0, -radius + 16 + size * 0.4, size * 0.7);
            }
            context.restore();
        }
    });
}

export function drawRose(
    context: Context,
    rose: HTMLCanvasElement,
    x: number,
    y: number,
    heading: number
): void {
    context.save();
    context.translate(x, y);
    context.rotate(-heading * radians);
    context.drawImage(rose, -rose.width / 2, -rose.height / 2);
    context.restore();
}

export function drawHeadingBug(
    context: Context,
    x: number,
    y: number,
    radius: number,
    angle: number,
    color: string
): void {
    context.save();
    context.translate(x, y);
    context.rotate(angle * radians);
    stroke(context, color, 4);
    context.beginPath();
    context.moveTo(0, -radius);
    context.lineTo(-9, -radius - 13);
    context.lineTo(-18, -radius - 13);
    context.lineTo(-18, -radius);
    context.lineTo(18, -radius);
    context.lineTo(18, -radius - 13);
    context.lineTo(9, -radius - 13);
    context.closePath();
    context.stroke();
    context.restore();
}

/** Upper arc of a rose below the Boeing primary display, with the heading index on top. */
export function compassArc(x: number, y: number, radius: number, size: number) {
    const rose = roseLayer(radius, size);
    const disc = layer(rose.width, rose.height, (context) => {
        context.fillStyle = COLOR.panel;
        context.beginPath();
        context.arc(rose.width / 2, rose.height / 2, radius, 0, Math.PI * 2);
        context.fill();
        context.drawImage(rose, 0, 0);
    });
    return (context: Context, heading: number, bug: number, track: number) => {
        drawRose(context, disc, x, y, heading);
        drawHeadingBug(context, x, y, radius, bug - heading, COLOR.magenta);
        stroke(context, COLOR.white, 3);
        line(context, x, y - radius, x - 11, y - radius - 16);
        line(context, x, y - radius, x + 11, y - radius - 16);
        line(context, x - 11, y - radius - 16, x + 11, y - radius - 16);
        context.save();
        context.translate(x, y);
        context.rotate((track - heading) * radians);
        stroke(context, COLOR.green, 3);
        line(context, 0, -radius, 0, -radius + 60);
        context.restore();
    };
}
