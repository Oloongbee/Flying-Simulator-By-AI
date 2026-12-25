/** Canvas, texture, refresh scheduling and small drawing helpers shared by all screens. */
import { CanvasTexture, LinearMipmapLinearFilter, SRGBColorSpace } from "three";
import type { CockpitUpdate } from "../../core/types";
import { createFlightData, type FlightData, refreshFlightData } from "./flight-data";
import type { CockpitDisplay } from "./types";

export type Context = CanvasRenderingContext2D;
export type Painter = (context: Context, update: CockpitUpdate, data: FlightData) => void;

export const COLOR = {
    black: "#000000",
    white: "#f2f2f2",
    grey: "#8c9096",
    green: "#19e34a",
    cyan: "#22d8ee",
    magenta: "#ff4ddb",
    amber: "#ffa51f",
    yellow: "#ffe21a",
    red: "#ff2a1f",
    sky: "#1d72c4",
    ground: "#7a4a22",
    tape: "#4b5058",
    panel: "#20242b",
};

const FAMILY = '"Roboto Condensed", "Arial Narrow", "Helvetica Neue", Arial, sans-serif';
const fonts = new Map<number, string>();
const integers = new Map<number, string>();

export function font(size: number): string {
    let value = fonts.get(size);
    if (!value) {
        value = `600 ${size}px ${FAMILY}`;
        fonts.set(size, value);
    }
    return value;
}

/** Cached integer to string, so that redraws do not build new strings. */
export function intText(value: number): string {
    const rounded = Math.round(value) || 0;
    let result = integers.get(rounded);
    if (result === undefined) {
        result = String(rounded);
        integers.set(rounded, result);
    }
    return result;
}

const padded = new Map<string, string>();
export function padText(value: number, length: number): string {
    const plain = intText(value);
    if (plain.length >= length) return plain;
    const key = `${length}:${plain}`;
    let result = padded.get(key);
    if (result === undefined) {
        result = plain.padStart(length, "0");
        padded.set(key, result);
    }
    return result;
}

/** One decimal place. */
export function tenthText(value: number): string {
    const tenths = Math.round(Math.abs(value) * 10);
    const key = `t${value < 0 && tenths > 0 ? "-" : ""}${tenths}`;
    let result = padded.get(key);
    if (result === undefined) {
        result = `${key.slice(1, key.length - String(tenths).length)}${(tenths / 10).toFixed(1)}`;
        padded.set(key, result);
    }
    return result;
}

export function text(
    context: Context,
    value: string,
    x: number,
    y: number,
    size: number,
    color: string = COLOR.white,
    align: CanvasTextAlign = "center"
): void {
    context.font = font(size);
    context.fillStyle = color;
    context.textAlign = align;
    context.fillText(value, x, y);
}

export function line(context: Context, x1: number, y1: number, x2: number, y2: number): void {
    context.beginPath();
    context.moveTo(x1, y1);
    context.lineTo(x2, y2);
    context.stroke();
}

export function stroke(context: Context, color: string, width: number): void {
    context.strokeStyle = color;
    context.lineWidth = width;
}

export function box(
    context: Context,
    x: number,
    y: number,
    width: number,
    height: number,
    color: string,
    fill: string = COLOR.black,
    lineWidth = 2
): void {
    context.fillStyle = fill;
    context.fillRect(x, y, width, height);
    stroke(context, color, lineWidth);
    context.strokeRect(x, y, width, height);
}

/** Closed polygon from a flat [x0, y0, x1, y1, …] list, offset by (x, y). */
export function polygon(context: Context, x: number, y: number, points: readonly number[]): void {
    context.beginPath();
    context.moveTo(x + points[0], y + points[1]);
    for (let i = 2; i < points.length; i += 2) context.lineTo(x + points[i], y + points[i + 1]);
    context.closePath();
}

/** Offscreen canvas for a layer that is painted once. */
export function layer(width: number, height: number, paint: (context: Context) => void) {
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const context = canvas.getContext("2d")!;
    context.textBaseline = "middle";
    paint(context);
    return canvas;
}

/** Simulation time of the last redraw of any screen: slow screens avoid sharing a frame. */
let busyStamp = Number.NaN;

export function createScreen(
    width: number,
    height: number,
    rate: number,
    painter: Painter
): CockpitDisplay {
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const context = canvas.getContext("2d", { alpha: false })!;
    const texture = new CanvasTexture(canvas);
    texture.colorSpace = SRGBColorSpace;
    texture.minFilter = LinearMipmapLinearFilter;
    texture.anisotropy = 8;
    const data = createFlightData();
    const interval = 1 / rate;
    const fast = rate >= 20;
    let elapsed = Number.POSITIVE_INFINITY;
    let drawn = false;
    let powered = true;

    return {
        texture,
        aspect: width / height,
        update(update) {
            const { state, controls } = update;
            const power = controls.switches.battery && state.busVoltage > 5;
            elapsed += update.delta;
            if (power === powered && drawn) {
                if (!power || elapsed < interval - 0.004) return;
                if (!fast && state.time === busyStamp && elapsed < interval * 2) return;
            }
            powered = power;
            drawn = true;
            elapsed = 0;
            busyStamp = state.time;
            context.fillStyle = COLOR.black;
            context.fillRect(0, 0, width, height);
            if (power) {
                refreshFlightData(data, update);
                context.save();
                context.textBaseline = "middle";
                painter(context, update, data);
                context.restore();
            }
            texture.needsUpdate = true;
        },
    };
}
