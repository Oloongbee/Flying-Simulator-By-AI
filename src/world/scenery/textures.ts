/** Procedural canvas textures. */
import { CanvasTexture, RepeatWrapping, SRGBColorSpace } from "three";
import { createRandom } from "./random";

export function makeCanvas(width: number, height: number) {
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    return { canvas, paint: canvas.getContext("2d")! };
}

export function toTexture(canvas: HTMLCanvasElement, repeat = true): CanvasTexture {
    const texture = new CanvasTexture(canvas);
    texture.colorSpace = SRGBColorSpace;
    texture.anisotropy = 16;
    if (repeat) {
        texture.wrapS = RepeatWrapping;
        texture.wrapT = RepeatWrapping;
    }
    return texture;
}

/** Draws `draw` nine times so that shapes crossing an edge wrap around. */
function wrapped(paint: CanvasRenderingContext2D, size: number, draw: () => void): void {
    for (const dx of [-size, 0, size]) {
        for (const dy of [-size, 0, size]) {
            paint.save();
            paint.translate(dx, dy);
            draw();
            paint.restore();
        }
    }
}

interface PavementStyle {
    base: number;
    grain: number;
    blotches: number;
    seams: number;
    /** Slab joints per tile, for concrete. */
    joints: number;
}

export const ASPHALT_STYLE = { base: 90, grain: 34, blotches: 90, seams: 16, joints: 0 };
export const CONCRETE_STYLE = { base: 134, grain: 20, blotches: 70, seams: 6, joints: 4 };
const pavements = new Map<string, CanvasTexture>();

/** Identical requests share one texture, which also saves loading time. */
export function pavementTexture(style: PavementStyle, seed: number): CanvasTexture {
    const key = `${seed} ${Object.values(style).join()}`;
    const made = pavements.get(key) ?? paintPavement(style, seed);
    pavements.set(key, made);
    return made;
}

function paintPavement(style: PavementStyle, seed: number): CanvasTexture {
    const size = 1024;
    const random = createRandom(seed);
    const { canvas, paint } = makeCanvas(size, size);
    const image = paint.createImageData(size, size);
    for (let index = 0; index < size * size; index++) {
        let level = style.base + (random() - 0.5) * style.grain;
        const stone = random();
        level += stone > 0.985 ? 38 : stone < 0.02 ? -24 : 0;
        image.data[index * 4] = level + 1;
        image.data[index * 4 + 1] = level;
        image.data[index * 4 + 2] = level - 1;
        image.data[index * 4 + 3] = 255;
    }
    paint.putImageData(image, 0, 0);
    for (let index = 0; index < style.blotches; index++) {
        const x = random() * size;
        const y = random() * size;
        const radius = 20 + random() * 130;
        const tone = random() > 0.5 ? "255,250,240" : "0,0,0";
        const alpha = 0.03 + random() * 0.06;
        wrapped(paint, size, () => {
            const gradient = paint.createRadialGradient(x, y, 0, x, y, radius);
            gradient.addColorStop(0, `rgba(${tone},${alpha})`);
            gradient.addColorStop(1, `rgba(${tone},0)`);
            paint.fillStyle = gradient;
            paint.fillRect(x - radius, y - radius, radius * 2, radius * 2);
        });
    }
    paint.lineCap = "round";
    for (let index = 0; index < style.seams; index++) {
        const points = [[random() * size, random() * size]];
        const heading = random() > 0.5 ? 0 : Math.PI / 2;
        for (let step = 0; step < 14; step++) {
            const [x, y] = points[step];
            const angle = heading + (random() - 0.5) * 1.1;
            points.push([x + Math.cos(angle) * 22, y + Math.sin(angle) * 22]);
        }
        paint.strokeStyle = `rgba(12,12,14,${0.3 + random() * 0.4})`;
        paint.lineWidth = 1.2 + random() * 2.2;
        wrapped(paint, size, () => {
            paint.beginPath();
            points.forEach(([x, y]) => paint.lineTo(x, y));
            paint.stroke();
        });
    }
    if (style.joints > 0) {
        paint.fillStyle = "rgba(20,20,20,0.45)";
        for (let index = 0; index < style.joints; index++) {
            const at = (index * size) / style.joints;
            paint.fillRect(at, 0, 3, size);
            paint.fillRect(0, at, size, 3);
        }
    }
    return toTexture(canvas);
}

/** White-ish paint with flaked patches. */
export function paintTexture(): CanvasTexture {
    const size = 256;
    const random = createRandom(31);
    const { canvas, paint } = makeCanvas(size, size);
    const image = paint.createImageData(size, size);
    for (let index = 0; index < size * size; index++) {
        const level = 232 - random() * 40 - (random() > 0.96 ? 60 : 0);
        image.data.set([level, level, level, 255], index * 4);
    }
    paint.putImageData(image, 0, 0);
    return toTexture(canvas);
}

/** Tyre marks; canvas y runs along the runway. */
export function rubberTexture(): CanvasTexture {
    const width = 256;
    const height = 1024;
    const random = createRandom(57);
    const { canvas, paint } = makeCanvas(width, height);
    for (let index = 0; index < 700; index++) {
        const wheel = random() > 0.5 ? 0.33 : 0.67;
        const x = (wheel + (random() - 0.5) * 0.3 * random()) * width;
        const length = 40 + random() * 220;
        const y = height * (0.5 + (random() - 0.5) * (random() + random()) * 0.5) - length / 2;
        const gradient = paint.createLinearGradient(0, y, 0, y + length);
        const alpha = 0.05 + random() * 0.2;
        gradient.addColorStop(0, "rgba(10,10,10,0)");
        gradient.addColorStop(0.5, `rgba(10,10,10,${alpha})`);
        gradient.addColorStop(1, "rgba(10,10,10,0)");
        paint.fillStyle = gradient;
        paint.fillRect(x, y, 1.5 + random() * 3.5, length);
    }
    return toTexture(canvas, false);
}

/** Stroke paths of runway digits on a 2 x 6 grid. */
const DIGITS: Record<string, number[][]> = {
    "0": [[0, 1, 0, 5, 0.5, 6, 1.5, 6, 2, 5, 2, 1, 1.5, 0, 0.5, 0, 0, 1]],
    "1": [[0.3, 1.2, 1.2, 0, 1.2, 6]],
    "2": [[0, 1, 0.5, 0, 1.5, 0, 2, 1, 2, 2, 0, 6, 2, 6]],
    "3": [[0, 0, 2, 0, 0.8, 2.4, 1.5, 2.6, 2, 3.5, 2, 5, 1.5, 6, 0.5, 6, 0, 5]],
    "4": [[1.5, 6, 1.5, 0, 0, 4.2, 2, 4.2]],
    "6": [[1.6, 0, 0, 3.5, 0, 5, 0.5, 6, 1.5, 6, 2, 5, 2, 4, 1.5, 3, 0.2, 3.1]],
    "7": [[0, 0, 2, 0, 0.6, 6]],
    "9": [[0.4, 6, 2, 2.5, 2, 1, 1.5, 0, 0.5, 0, 0, 1, 0, 2, 0.5, 3, 1.8, 2.9]],
};

/** A designator such as "09"; the canvas top is the far end as seen by the landing pilot. */
export function designatorTexture(designator: string): CanvasTexture {
    const { canvas, paint } = makeCanvas(512, 512);
    paint.strokeStyle = "#dcdcd4";
    paint.lineWidth = 46;
    paint.lineJoin = "miter";
    [...designator].forEach((digit, place) => {
        for (const path of DIGITS[digit] ?? []) {
            paint.beginPath();
            for (let index = 0; index < path.length; index += 2) {
                paint.lineTo(60 + place * 260 + path[index] * 66, 28 + path[index + 1] * 76);
            }
            paint.stroke();
        }
    });
    return toTexture(canvas, false);
}
