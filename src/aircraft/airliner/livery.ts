// Canvas painting of the fuselage sides and the fin, addressed in body-frame metres.
import { CanvasTexture, SRGBColorSpace } from "three";
import type { AirlinerConfig } from "./types.ts";

const WIDTH = 4096;
const SIDE_HEIGHT = 512;
const FONT = `"PingFang SC", "Noto Sans CJK SC", "Helvetica Neue", Arial, sans-serif`;

/** One side of the fuselage. Shapes are mirrored with the side, lettering is not. */
export interface Sheet {
    right: boolean;
    fill(points: [number, number][], colour: string): void;
    line(points: [number, number][], colour: string, width: number): void;
    text(value: string, z: number, y: number, height: number, colour: string): void;
    window(z: number, y: number, width: number, height: number): void;
    door(z: number, y: number, width: number, height: number): void;
}

export type SheetPainter = (sheet: Sheet) => void;

function canvas(width: number, height: number): CanvasRenderingContext2D {
    const element = document.createElement("canvas");
    element.width = width;
    element.height = height;
    return element.getContext("2d")!;
}

function toTexture(context: CanvasRenderingContext2D): CanvasTexture {
    const texture = new CanvasTexture(context.canvas);
    texture.colorSpace = SRGBColorSpace;
    texture.anisotropy = 8;
    return texture;
}

export function fuselageTexture(config: AirlinerConfig): CanvasTexture {
    const context = canvas(WIDTH, SIDE_HEIGHT * 2);
    const { yMin, yMax, paint } = config.livery;
    const zMin = config.fuselage[0][0];
    const zMax = config.fuselage[config.fuselage.length - 1][0];
    const perMetreX = WIDTH / (zMax - zMin);
    const perMetreY = SIDE_HEIGHT / (yMax - yMin);
    for (const right of [false, true]) {
        const x = (z: number) => (right ? zMax - z : z - zMin) * perMetreX;
        const y = (value: number) => (yMax - value) * perMetreY;
        const trace = (points: [number, number][]) => {
            context.beginPath();
            for (const [z, height] of points) context.lineTo(x(z), y(height));
        };
        const rounded = (z: number, mid: number, width: number, height: number) => {
            context.beginPath();
            context.roundRect(
                x(z) - (width / 2) * perMetreX,
                y(mid) - (height / 2) * perMetreY,
                width * perMetreX,
                height * perMetreY,
                Math.min(width * perMetreX, height * perMetreY) * 0.4
            );
        };
        context.save();
        context.translate(0, right ? SIDE_HEIGHT : 0);
        context.beginPath();
        context.rect(0, 0, WIDTH, SIDE_HEIGHT);
        context.clip();
        context.fillStyle = "#f1f3f4";
        context.fillRect(0, 0, WIDTH, SIDE_HEIGHT);
        const sheet: Sheet = {
            right,
            fill(points, colour) {
                trace(points);
                context.fillStyle = colour;
                context.fill();
            },
            line(points, colour, width) {
                trace(points);
                context.strokeStyle = colour;
                context.lineWidth = width * perMetreY;
                context.stroke();
            },
            text(value, z, height, size, colour) {
                context.save();
                context.translate(x(z), y(height));
                context.scale((size * perMetreX) / 100, (size * perMetreY) / 100);
                context.fillStyle = colour;
                context.font = `bold 100px ${FONT}`;
                context.textAlign = "center";
                context.textBaseline = "middle";
                context.fillText(value, 0, 0);
                context.restore();
            },
            window(z, height, width, tall) {
                rounded(z, height, width, tall);
                context.fillStyle = "#1c2833";
                context.fill();
                context.strokeStyle = "#8d979f";
                context.lineWidth = 1.5;
                context.stroke();
            },
            door(z, height, width, tall) {
                rounded(z, height, width, tall);
                context.strokeStyle = "rgba(70,80,90,0.8)";
                context.lineWidth = 2.5;
                context.stroke();
                sheet.window(z, height + tall * 0.2, 0.18, 0.26);
            },
        };
        paint(sheet);
        // Frame joints and lap seams.
        context.fillStyle = "rgba(50,60,75,0.11)";
        for (let z = zMin + 4; z < zMax - 2; z += 2.6) context.fillRect(x(z), 0, 1.5, SIDE_HEIGHT);
        for (const level of [0.2, 0.42, 0.68, 0.84]) {
            context.fillRect(0, SIDE_HEIGHT * level, WIDTH, 1.2);
        }
        // Faint streaks of grime running aft along the belly.
        for (let i = 0; i < 260; i++) {
            const along = (i * 1597) % WIDTH;
            const down = SIDE_HEIGHT * (0.7 + (((i * 733) % 100) / 100) * 0.3);
            context.fillStyle = `rgba(90,82,70,${0.02 + (i % 5) * 0.008})`;
            context.fillRect(along, down, 30 + ((i * 91) % 140), 1 + (i % 3));
        }
        context.restore();
    }
    return toTexture(context);
}

/** Side projection of the fin: z from `from` to `to`, y from `low` to `high`. */
export function finTexture(
    config: AirlinerConfig,
    from: number,
    to: number,
    low: number,
    high: number
): CanvasTexture {
    const context = canvas(512, 512);
    config.livery.paintFin(
        context,
        (z) => ((z - from) / (to - from)) * 512,
        (y) => ((high - y) / (high - low)) * 512
    );
    return toTexture(context);
}
