/** Printed radio panels and control display units for the pedestal. */
import { box } from "../cockpit/geometry";
import type { Deck } from "./deck";
import type { Surface } from "./surface";

export function createRadioPanel(
    deck: Deck,
    surface: Surface,
    x: number,
    y: number,
    title: string,
    frequencies: [string, string]
): void {
    const { paint } = surface;
    const { batch, materials } = deck;
    paint.rect(x, y, 0.21, 0.11, "#2a2d31", 0.006);
    paint.text(x, y + 0.041, title, 0.012);
    for (const side of [-1, 1]) {
        paint.rect(x + side * 0.055, y + 0.012, 0.085, 0.028, "#0a0b0c", 0.003);
        paint.text(x + side * 0.055, y + 0.012, frequencies[side < 0 ? 0 : 1], 0.02, "#ffb640");
        paint.screw(x + side * 0.095, y - 0.045);
        surface.knob(batch, materials.plastic, materials.white, x + side * 0.055, y - 0.027, 0.013);
    }
    paint.text(x - 0.055, y + 0.033, "ACTIVE", 0.008);
    paint.text(x + 0.055, y + 0.033, "STBY", 0.008);
    paint.text(x, y - 0.027, "XFR", 0.01);
}

/** Flight management keyboard with its little green-and-white page. */
export function createControlUnit(
    deck: Deck,
    surface: Surface,
    x: number,
    y: number,
    lines: [string, string][]
): void {
    const { paint, height } = surface;
    const width = 0.15;
    const tall = Math.min(0.265, height - 0.01);
    paint.rect(x, y, width, tall, "#2b2e33", 0.008);
    const screenTop = y + tall / 2 - 0.012;
    paint.rect(x, screenTop - 0.055, width - 0.03, 0.11, "#050807", 0.003);
    lines.forEach(([left, right], index) => {
        const row = screenTop - 0.012 - index * 0.0145;
        const color = index === 0 ? "#f4f4f4" : "#5cff8a";
        paint.text(x - width / 2 + 0.019, row, left, 0.0105, color, "left");
        paint.text(x + width / 2 - 0.019, row, right, 0.0105, color, "right");
    });
    for (let i = 0; i < 6; i++) {
        for (const side of [-1, 1]) {
            paint.rect(x + side * 0.068, screenTop - 0.025 - i * 0.0145, 0.009, 0.008, "#0e0f11");
        }
    }
    const keys = "ABCDEFGHIJKLMNOPQRSTUVWXYZ123456789.0±";
    const top = screenTop - 0.128;
    const step = (tall - 0.15) / 6;
    for (let i = 0; i < keys.length; i++) {
        const across = x - 0.05 + (i % 7) * 0.0167;
        const down = top - Math.floor(i / 7) * step;
        paint.rect(across, down, 0.0135, step * 0.75, "#0f1013", 0.002);
        paint.text(across, down, keys[i], 0.0085);
    }
    for (const side of [-1, 1]) {
        surface.mount(
            deck.batch,
            box(0.008, tall, 0.012, 0.003),
            deck.materials.bezel,
            x + side * (width / 2),
            y,
            0.004
        );
    }
}
