// Canvas textures: livery, panel lines, rivets, propeller blur disc and light glow.
import { CanvasTexture, SRGBColorSpace } from "three";

export const NAVY = "#16284a";
export const ACCENT_RED = "#a8382f";
const WHITE = "#eef0ee";

/** Side-projection window of the fuselage texture. */
export const LIVERY_BOUNDS = { zMin: -2.2, zMax: 5.8, yMin: -0.75, yMax: 0.75 };
const LIVERY_WIDTH = 2048;
const LIVERY_HALF = 512;

type Draw = (context: CanvasRenderingContext2D) => void;

function canvasTexture(width: number, height: number, draw: Draw, colour = true): CanvasTexture {
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    draw(canvas.getContext("2d")!);
    const texture = new CanvasTexture(canvas);
    if (colour) texture.colorSpace = SRGBColorSpace;
    texture.anisotropy = 8;
    return texture;
}

function liveryX(z: number, rightSide: boolean): number {
    const u = (z - LIVERY_BOUNDS.zMin) / (LIVERY_BOUNDS.zMax - LIVERY_BOUNDS.zMin);
    return (rightSide ? 1 - u : u) * LIVERY_WIDTH;
}

function liveryY(y: number): number {
    const v = (y - LIVERY_BOUNDS.yMin) / (LIVERY_BOUNDS.yMax - LIVERY_BOUNDS.yMin);
    return (1 - v) * LIVERY_HALF;
}

/** Points (z, y) of the upper edge of the navy belly; the red pinstripe rides above it. */
const BELLY: [number, number][] = [
    [-2.2, -0.3],
    [-1.0, -0.32],
    [0.4, -0.36],
    [1.6, -0.33],
    [2.6, -0.3],
    [3.6, -0.14],
    [4.6, 0.02],
    [5.8, 0.14],
];

function paintStripes(context: CanvasRenderingContext2D, right: boolean): void {
    const trace = (lift: number) => {
        BELLY.forEach(([z, y], i) => {
            const method = i === 0 ? "moveTo" : "lineTo";
            context[method](liveryX(z, right), liveryY(y + lift));
        });
    };
    context.fillStyle = NAVY;
    context.beginPath();
    trace(0);
    context.lineTo(liveryX(5.8, right), liveryY(-0.8));
    context.lineTo(liveryX(-2.2, right), liveryY(-0.8));
    context.fill();
    context.strokeStyle = ACCENT_RED;
    context.lineWidth = 11;
    context.beginPath();
    trace(0.055);
    context.stroke();
}

const SEAMS_Z = [-1.72, -1.05, -0.45, 0.55, 1.27, 1.95, 2.65, 3.4, 4.15, 4.9];

function paintSeams(context: CanvasRenderingContext2D, right: boolean, bump: boolean): void {
    context.strokeStyle = bump ? "#404040" : "rgba(40,50,60,0.22)";
    context.fillStyle = bump ? "#c8c8c8" : "rgba(60,70,80,0.2)";
    context.lineWidth = 1.5;
    for (const z of SEAMS_Z) {
        const x = liveryX(z, right);
        context.beginPath();
        context.moveTo(x, 0);
        context.lineTo(x, LIVERY_HALF);
        context.stroke();
        for (let y = 6; y < LIVERY_HALF; y += 13) context.fillRect(x + 5, y, 2.5, 2.5);
    }
    for (const y of [-0.42, -0.05]) {
        const row = liveryY(y);
        context.beginPath();
        context.moveTo(liveryX(1.3, right), row);
        context.lineTo(liveryX(4.9, right), row);
        context.stroke();
    }
    // Cabin door and baggage door outlines.
    context.lineWidth = 3;
    context.strokeStyle = bump ? "#202020" : "rgba(30,40,50,0.55)";
    for (const [z0, z1, y0, y1] of [
        [-0.43, 0.54, -0.54, 0.55],
        [1.3, 1.72, -0.26, 0.1],
    ]) {
        const left = Math.min(liveryX(z0, right), liveryX(z1, right));
        const width = Math.abs(liveryX(z1, right) - liveryX(z0, right));
        context.beginPath();
        context.roundRect(left, liveryY(y1), width, liveryY(y0) - liveryY(y1), 22);
        context.stroke();
    }
}

/** Upper half of the canvas is the left side, lower half the right side. */
export function liveryTexture(bump: boolean): CanvasTexture {
    return canvasTexture(
        LIVERY_WIDTH,
        LIVERY_HALF * 2,
        (context) => {
            context.fillStyle = bump ? "#808080" : WHITE;
            context.fillRect(0, 0, LIVERY_WIDTH, LIVERY_HALF * 2);
            for (const right of [false, true]) {
                context.save();
                context.translate(0, right ? LIVERY_HALF : 0);
                context.beginPath();
                context.rect(0, 0, LIVERY_WIDTH, LIVERY_HALF);
                context.clip();
                if (!bump) paintStripes(context, right);
                paintSeams(context, right, bump);
                if (!bump) {
                    // The canvas is taller per metre than it is wide, so squeeze the lettering.
                    context.translate(liveryX(2.75, right), liveryY(-0.07));
                    context.scale(0.75, 1);
                    context.fillStyle = NAVY;
                    context.font = "italic bold 92px Helvetica, Arial, sans-serif";
                    context.textAlign = "center";
                    context.textBaseline = "middle";
                    context.fillText("B-172Y", 0, 0);
                }
                context.restore();
            }
        },
        !bump
    );
}

/** Ribs and rivet lines of the wing and tail skins, mapped as (x, z) metres with repeat. */
export function skinTexture(bump: boolean): CanvasTexture {
    const texture = canvasTexture(
        512,
        512,
        (context) => {
            context.fillStyle = bump ? "#808080" : WHITE;
            context.fillRect(0, 0, 512, 512);
            context.fillStyle = bump ? "#c0c0c0" : "rgba(60,70,80,0.2)";
            context.strokeStyle = bump ? "#404040" : "rgba(40,50,60,0.2)";
            context.lineWidth = 1.5;
            for (let x = 8; x < 512; x += 128) {
                context.beginPath();
                context.moveTo(x, 0);
                context.lineTo(x, 512);
                context.stroke();
                for (let y = 4; y < 512; y += 12) context.fillRect(x + 4, y, 2, 2);
            }
            for (const y of [90, 330]) {
                context.beginPath();
                context.moveTo(0, y);
                context.lineTo(512, y);
                context.stroke();
                for (let x = 4; x < 512; x += 12) context.fillRect(x, y + 4, 2, 2);
            }
        },
        !bump
    );
    texture.wrapS = texture.wrapT = 1000; // RepeatWrapping
    texture.repeat.set(1 / 1.6, 1 / 1.6);
    return texture;
}

/** Fin colours, side projection of z 3.6..6.1 and y 0..1.6. */
export function finTexture(): CanvasTexture {
    return canvasTexture(512, 328, (context) => {
        const toX = (z: number) => ((z - 3.6) / 2.5) * 512;
        const toY = (y: number) => (1 - y / 1.6) * 328;
        context.fillStyle = WHITE;
        context.fillRect(0, 0, 512, 328);
        const band = (low: number, high: number, colour: string) => {
            context.fillStyle = colour;
            context.beginPath();
            context.moveTo(toX(3.6), toY(low - 0.25));
            context.lineTo(toX(6.1), toY(low + 0.2));
            context.lineTo(toX(6.1), toY(high + 0.2));
            context.lineTo(toX(3.6), toY(high - 0.25));
            context.fill();
        };
        band(0.72, 1.06, NAVY);
        band(0.63, 0.68, ACCENT_RED);
    });
}

/** Motion blurred two-blade disc: faint smear, two soft streaks and the painted tip ring. */
export function propellerDiscTexture(): CanvasTexture {
    return canvasTexture(512, 512, (context) => {
        const ring = (radius: number, width: number, style: string) => {
            context.strokeStyle = style;
            context.lineWidth = width;
            context.beginPath();
            context.arc(256, 256, radius, 0, Math.PI * 2);
            context.stroke();
        };
        const smear = context.createRadialGradient(256, 256, 30, 256, 256, 254);
        smear.addColorStop(0, "rgba(40,42,46,0.22)");
        smear.addColorStop(0.55, "rgba(60,62,66,0.10)");
        smear.addColorStop(1, "rgba(60,62,66,0.05)");
        context.fillStyle = smear;
        context.beginPath();
        context.arc(256, 256, 254, 0, Math.PI * 2);
        context.fill();
        for (let blade = 0; blade < 2; blade++) {
            for (let i = 0; i < 24; i++) {
                const angle = blade * Math.PI + i * 0.022;
                context.fillStyle = `rgba(30,32,36,${0.04 * Math.sin((i / 23) * Math.PI)})`;
                context.beginPath();
                context.moveTo(256, 256);
                context.arc(256, 256, 252, angle, angle + 0.09);
                context.fill();
            }
        }
        ring(246, 7, "rgba(235,200,90,0.03)");
    });
}

export function glowTexture(): CanvasTexture {
    return canvasTexture(64, 64, (context) => {
        const gradient = context.createRadialGradient(32, 32, 0, 32, 32, 32);
        gradient.addColorStop(0, "rgba(255,255,255,1)");
        gradient.addColorStop(0.2, "rgba(255,255,255,0.6)");
        gradient.addColorStop(1, "rgba(255,255,255,0)");
        context.fillStyle = gradient;
        context.fillRect(0, 0, 64, 64);
    });
}
