/** Instrument panel face with its painted placards, and the glareshield above it. */
import {
    BufferAttribute,
    BufferGeometry,
    MeshStandardMaterial,
    RepeatWrapping,
    Vector2,
} from "three";
import { FONT, PanelContext } from "./gauge";
import { box, flatShape, knob, mesh } from "./geometry";
import * as at from "./layout";
import { colorTexture, createCanvas, seededRandom } from "./textures";

const WIDTH = 1.02;
const TOP = 0.132;
const BOTTOM = -0.3;
const PIXELS = 2000;

/** The glareshield drops towards the sides of the cabin. */
function droop(x: number): number {
    return 0.028 * (x / 0.51) ** 4;
}

/** Text placards: [x, y, text, size in mm]. */
const PLACARDS: [number, number, string, number][] = [
    [-0.405, -0.118, "ALT   BAT", 6],
    [-0.405, -0.166, "—— MASTER ——", 6],
    [-0.357, -0.113, "FUEL", 6],
    [-0.357, -0.121, "PUMP", 6],
    [-0.326, -0.118, "BCN", 6],
    [-0.295, -0.118, "LAND", 6],
    [-0.264, -0.118, "NAV", 6],
    [-0.233, -0.118, "STROBE", 6],
    [-0.19, -0.118, "AVIONICS", 6],
    [-0.46, -0.102, "MAGNETOS", 6],
    [-0.487, -0.129, "OFF", 5.5],
    [-0.478, -0.116, "R", 6],
    [-0.46, -0.113, "L", 6],
    [-0.442, -0.116, "BOTH", 5.5],
    [-0.434, -0.129, "START", 5.5],
    [-0.012, -0.156, "THROTTLE", 7],
    [-0.012, -0.165, "PUSH OPEN", 5],
    [0.066, -0.156, "MIXTURE", 7],
    [0.066, -0.165, "PULL LEAN", 5],
    [0.17, -0.09, "WING FLAPS", 7],
    [0.151, -0.115, "UP 0°", 6.5],
    [0.151, -0.145, "10°", 6.5],
    [0.151, -0.175, "20°", 6.5],
    [0.151, -0.205, "FULL 30°", 6.5],
    [-0.43, -0.2, "PARKING BRAKE", 6],
    [-0.265, -0.213, "CIRCUIT BREAKERS", 6],
    [0.36, 0.03, "CESSNA 172S  B-172Y", 11],
    [0.36, 0.008, "NO SMOKING", 7],
    [0.36, -0.006, "OPERATE IN NORMAL CATEGORY", 5.5],
    [0.36, -0.018, "MANEUVERING SPEED 105 KIAS", 5.5],
    [-0.14, -0.046, "BARO", 0],
];

function placardTextures() {
    const height = Math.round((TOP - BOTTOM) * PIXELS);
    const [canvas, draw] = createCanvas(WIDTH * PIXELS, height);
    const [glow, glowDraw] = createCanvas(WIDTH * PIXELS, height);
    const toX = (x: number) => (x + WIDTH / 2) * PIXELS;
    const toY = (y: number) => (TOP - y) * PIXELS;
    draw.fillStyle = "#53575b";
    draw.fillRect(0, 0, canvas.width, height);
    // Paint wear: faint speckles and scratches.
    const random = seededRandom(99);
    for (let index = 0; index < 5000; index++) {
        draw.fillStyle = random() > 0.5 ? "rgba(255,255,255,0.05)" : "rgba(0,0,0,0.08)";
        draw.fillRect(
            random() * canvas.width,
            random() * height,
            1 + random() * 14,
            1 + random() * 2
        );
    }
    // Darker sub panels for the radio stack and the lower switch row.
    draw.fillStyle = "#35383b";
    draw.fillRect(toX(-0.5), toY(-0.108), toX(-0.165) - toX(-0.5), toY(-0.19) - toY(-0.108));
    draw.fillRect(toX(-0.045), toY(0.125), toX(0.117) - toX(-0.045), toY(-0.3) - toY(0.125));
    glowDraw.fillStyle = "#000";
    glowDraw.fillRect(0, 0, glow.width, height);
    for (const target of [draw, glowDraw]) {
        target.fillStyle = "#e8e6dc";
        target.textAlign = "center";
        target.textBaseline = "middle";
        for (const [x, y, text, size] of PLACARDS) {
            if (!size) continue;
            target.font = `bold ${size * 2.3}px ${FONT}`;
            target.fillText(text, toX(x), toY(y));
        }
    }
    // Glove box outline.
    draw.strokeStyle = "#2b2d30";
    draw.lineWidth = 6;
    draw.strokeRect(toX(0.25), toY(-0.06), 0.22 * PIXELS, 0.14 * PIXELS);
    return { map: colorTexture(canvas), glow: colorTexture(glow) };
}

export function createPanel(context: PanelContext): void {
    const { group, materials, batch } = context;
    const outline: [number, number][] = [[-WIDTH / 2, BOTTOM]];
    outline.push([WIDTH / 2, BOTTOM]);
    for (let step = 24; step >= 0; step--) {
        const x = -WIDTH / 2 + (WIDTH * step) / 24;
        outline.push([x, TOP - droop(x)]);
    }
    const geometry = flatShape(outline);
    const positions = geometry.getAttribute("position");
    const uv = geometry.getAttribute("uv");
    for (let i = 0; i < positions.count; i++) {
        uv.setXY(i, positions.getX(i) / WIDTH + 0.5, (positions.getY(i) - BOTTOM) / (TOP - BOTTOM));
    }
    const { map, glow } = placardTextures();
    const grain = materials.grain.normalMap.clone();
    grain.wrapS = grain.wrapT = RepeatWrapping;
    grain.repeat.set(12, 5);
    const material = new MeshStandardMaterial({
        map,
        emissiveMap: glow,
        emissive: 0xff9a60,
        emissiveIntensity: 0,
        normalMap: grain,
        normalScale: new Vector2(0.3, 0.3),
        roughness: 0.6,
        metalness: 0.2,
    });
    context.backlit.push(material);
    group.add(mesh(geometry, material, [0, 0, at.PANEL_Z]));

    createGlareshield(context);

    // Panel screws and the closing strip along the bottom edge.
    for (let x = -0.48; x <= 0.49; x += 0.12) {
        batch.add(knob(0.0035, 0.004, 10), materials.metal, [x, -0.288, -0.799]);
    }
    batch.add(box(WIDTH, 0.016, 0.03, 0.006), materials.vinylDark, [0, BOTTOM, -0.8]);
    // Glove box latch.
    batch.add(box(0.03, 0.012, 0.01, 0.003), materials.metal, [0.36, -0.072, -0.795]);
    // Circuit breakers.
    for (let row = 0; row < 2; row++) {
        for (let index = 0; index < 9; index++) {
            const position = -0.35 + index * 0.021;
            batch.add(knob(0.006, 0.004, 12), materials.metal, [
                position,
                -0.232 - row * 0.028,
                -0.798,
            ]);
            batch.add(knob(0.0042, 0.012, 12), materials.plastic, [
                position,
                -0.232 - row * 0.028,
                -0.793,
            ]);
        }
    }
    // Cabin air and heat pull knobs on the right side.
    for (const x of [0.27, 0.32]) {
        batch.add(knob(0.003, 0.03, 8), materials.metal, [x, -0.25, -0.785]);
        batch.add(knob(0.011, 0.014), materials.plastic, [x, -0.25, -0.768]);
    }
}

/** Cross section of the glareshield as [z, height relative to y = 0]. */
const PROFILE: [number, number][] = [
    [-1.02, 0.146],
    [-0.93, 0.158],
    [-0.855, 0.161],
    [-0.805, 0.156],
    [-0.782, 0.147],
    [-0.777, 0.137],
    [-0.783, 0.129],
    [-0.8, 0.127],
];

function createGlareshield(context: PanelContext): void {
    const columns = 48;
    const vertices: number[] = [];
    const indices: number[] = [];
    for (let column = 0; column <= columns; column++) {
        const x = -0.52 + (1.04 * column) / columns;
        for (const [z, y] of PROFILE) vertices.push(x, y - droop(x), z);
    }
    const rows = PROFILE.length;
    for (let column = 0; column < columns; column++) {
        for (let row = 0; row < rows - 1; row++) {
            const first = column * rows + row;
            const next = first + rows;
            indices.push(first, first + 1, next, first + 1, next + 1, next);
        }
    }
    const geometry = new BufferGeometry();
    geometry.setAttribute("position", new BufferAttribute(new Float32Array(vertices), 3));
    geometry.setAttribute(
        "uv",
        new BufferAttribute(new Float32Array((vertices.length / 3) * 2), 2)
    );
    geometry.setIndex(indices);
    geometry.computeVertexNormals();
    const { batch, materials } = context;
    batch.add(geometry, materials.glareshield);
    // Stitched seam just behind the padded lip.
    for (let x = -0.505; x < 0.505; x += 0.0105) {
        batch.add(
            box(0.0065, 0.0011, 0.0016),
            materials.stitch,
            [x, 0.1566 - droop(x), -0.806],
            [0.4, 0, 0]
        );
    }
}
