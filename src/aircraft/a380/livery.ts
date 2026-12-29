// Plum and amber colours of the fictional Cloud Whale Airlines.
import type { SheetPainter } from "../airliner/livery.ts";
import type { ToPixel } from "../airliner/types.ts";

const PLUM = "#3d2352";
const AMBER = "#e0932b";
const LILAC = "#a58fc4";

export const paintLivery: SheetPainter = (sheet) => {
    // Plum belly rising in one long wave into the tail.
    sheet.fill(
        [
            [-24, -3],
            [-4, -2.1],
            [9, -1.5],
            [18, -0.2],
            [24, 2.0],
            [29, 5.6],
            [37.5, 5.6],
            [37.5, -3],
        ],
        PLUM
    );
    sheet.line(
        [
            [-27, -2.6],
            [-5, -1.75],
            [8, -1.1],
            [17, 0.25],
            [23, 2.5],
            [27.6, 5.6],
        ],
        AMBER,
        0.34
    );
    sheet.line(
        [
            [-20, -1.7],
            [6, -0.65],
            [15.5, 0.6],
            [21.5, 2.8],
            [26, 5.6],
        ],
        LILAC,
        0.13
    );
    // Two decks of windows.
    for (let z = -24.5; z < 24; z += 0.56) {
        if (![-12, -2, 10].some((door) => Math.abs(z - door) < 0.8))
            sheet.window(z, 0.55, 0.24, 0.34);
    }
    for (let z = -27.5; z < 21; z += 0.56) {
        if (![-13, 1, 12].some((door) => Math.abs(z - door) < 0.8))
            sheet.window(z, 3.45, 0.23, 0.33);
    }
    for (const z of [-26.5, -12, -2, 10, 21.5]) sheet.door(z, 0.3, 1.05, 1.9);
    for (const z of [-22.5, -13, 1, 12, 19.5]) sheet.door(z, 3.2, 0.95, 1.85);
    sheet.text("云鲸航空  CLOUD WHALE", -18, 2.05, 1.35, PLUM);
    sheet.text("B-380W", 16.5, 2.2, 0.75, PLUM);
};

export function paintFin(context: CanvasRenderingContext2D, x: ToPixel, y: ToPixel): void {
    context.fillStyle = PLUM;
    context.fillRect(0, 0, 512, 512);
    // A whale's fluke lifting out of two swells.
    const wave = (height: number, width: number, colour: string) => {
        context.strokeStyle = colour;
        context.lineWidth = width;
        context.beginPath();
        context.moveTo(x(17), y(height));
        context.bezierCurveTo(x(25), y(height + 3), x(31), y(height - 2), x(40), y(height + 1.5));
        context.stroke();
    };
    wave(7.0, 30, AMBER);
    wave(5.6, 12, LILAC);
    context.fillStyle = "#f4f1f7";
    context.beginPath();
    context.moveTo(x(30), y(9));
    context.quadraticCurveTo(x(30.6), y(12), x(27), y(14.4));
    context.quadraticCurveTo(x(30.2), y(14.2), x(31.3), y(12.6));
    context.quadraticCurveTo(x(33), y(15), x(36.5), y(15.8));
    context.quadraticCurveTo(x(33), y(12.6), x(32.3), y(9));
    context.closePath();
    context.fill();
}
