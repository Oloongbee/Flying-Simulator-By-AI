/** One canvas pair (colour and backlight) holding the printed faces of every panel. */
import { CanvasTexture, MeshStandardMaterial } from "three";
import { colorTexture, createCanvas } from "../cockpit/textures";

const SIZE = 2880;
/** The backlight only needs to outline the lettering, so it is stored smaller. */
const GLOW_SCALE = 0.5;
/** Ordinary white lettering; other colours keep their own hue when backlit. */
const PRINT = "#eeeee6";
const FONT = '"Helvetica Neue", Arial, sans-serif';

export interface Region {
    left: number;
    top: number;
    /** Pixels per metre. */
    density: number;
    width: number;
    height: number;
}

export type Align = "left" | "center" | "right";

/** Draws in panel metres: origin at the panel centre, y up. */
export class Painter {
    constructor(
        private readonly colour: CanvasRenderingContext2D,
        private readonly glow: CanvasRenderingContext2D,
        private readonly region: Region
    ) {}

    private px(x: number): number {
        return this.region.left + (x + this.region.width / 2) * this.region.density;
    }

    private py(y: number): number {
        return this.region.top + (this.region.height / 2 - y) * this.region.density;
    }

    rect(x: number, y: number, width: number, height: number, fill: string, radius = 0): void {
        const scale = this.region.density;
        this.colour.fillStyle = fill;
        this.colour.beginPath();
        this.colour.roundRect(
            this.px(x - width / 2),
            this.py(y + height / 2),
            width * scale,
            height * scale,
            radius * scale
        );
        this.colour.fill();
    }

    frame(x: number, y: number, width: number, height: number, stroke = "#d8d8d0"): void {
        const scale = this.region.density;
        this.colour.strokeStyle = stroke;
        this.colour.lineWidth = 0.0012 * scale;
        this.colour.strokeRect(
            this.px(x - width / 2),
            this.py(y + height / 2),
            width * scale,
            height * scale
        );
    }

    line(
        x0: number,
        y0: number,
        x1: number,
        y1: number,
        stroke = "#d8d8d0",
        weight = 0.0012
    ): void {
        this.colour.strokeStyle = stroke;
        this.colour.lineWidth = weight * this.region.density;
        this.colour.beginPath();
        this.colour.moveTo(this.px(x0), this.py(y0));
        this.colour.lineTo(this.px(x1), this.py(y1));
        this.colour.stroke();
    }

    disc(x: number, y: number, radius: number, fill: string): void {
        this.colour.fillStyle = fill;
        this.colour.beginPath();
        this.colour.arc(this.px(x), this.py(y), radius * this.region.density, 0, Math.PI * 2);
        this.colour.fill();
    }

    screw(x: number, y: number): void {
        this.disc(x, y, 0.0045, "#2b2d30");
        this.line(x - 0.0025, y - 0.0025, x + 0.0025, y + 0.0025, "#8b8e92", 0.0009);
    }

    text(
        x: number,
        y: number,
        content: string,
        size: number,
        fill = PRINT,
        align: Align = "center"
    ): void {
        for (const context of [this.colour, this.glow]) {
            context.font = `600 ${size * this.region.density}px ${FONT}`;
            context.textAlign = align;
            context.textBaseline = "middle";
            context.fillStyle = context === this.colour || fill !== PRINT ? fill : "#fff";
            context.fillText(content, this.px(x), this.py(y));
        }
    }
}

export function createAtlas() {
    const [canvas, colour] = createCanvas(SIZE, SIZE);
    const [glowCanvas, glow] = createCanvas(SIZE * GLOW_SCALE, SIZE * GLOW_SCALE);
    glow.fillStyle = "#000";
    glow.fillRect(0, 0, glowCanvas.width, glowCanvas.height);
    glow.scale(GLOW_SCALE, GLOW_SCALE);
    const texture: CanvasTexture = colorTexture(canvas);
    const material = new MeshStandardMaterial({
        map: texture,
        emissiveMap: colorTexture(glowCanvas),
        emissive: 0xffbc7a,
        emissiveIntensity: 0,
        roughness: 0.75,
        metalness: 0.05,
    });
    // Simple shelf packing: panels are few and registered once at start.
    let left = 0;
    let top = 0;
    let shelf = 0;
    return {
        size: SIZE,
        material,
        allocate(width: number, height: number, density: number): [Region, Painter] {
            const pixelWidth = Math.ceil(width * density) + 4;
            const pixelHeight = Math.ceil(height * density) + 4;
            if (left + pixelWidth > SIZE) {
                left = 0;
                top += shelf;
                shelf = 0;
            }
            if (top + pixelHeight > SIZE) console.warn("flight deck atlas is full");
            const region = { left: left + 2, top: top + 2, density, width, height };
            left += pixelWidth;
            shelf = Math.max(shelf, pixelHeight);
            return [region, new Painter(colour, glow, region)];
        },
    };
}

export type Atlas = ReturnType<typeof createAtlas>;
