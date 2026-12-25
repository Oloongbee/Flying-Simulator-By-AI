import { CircleGeometry, RingGeometry } from "three";
import type { Updater } from "./flight-instruments";
import { backlitMaterial, bezel, Dial, PanelContext } from "./gauge";
import { flatShape, mesh } from "./geometry";
import { Gyro } from "./gyro";
import * as at from "./layout";
import { colorTexture, createCanvas } from "./textures";

const RADIUS = at.DIAL_RADIUS;
const CARD_RADIUS = RADIUS * 0.8;
/** Metres of card travel per degree of pitch. */
const PITCH_SCALE = 0.0011;
/** The card texture covers this many metres horizontally and vertically. */
const CARD_WIDTH = 0.08;
const CARD_HEIGHT = 0.24;

function cardTexture() {
    const [canvas, draw] = createCanvas(512, 1536);
    const pixels = 1536 / CARD_HEIGHT;
    const horizon = 768;
    const sky = draw.createLinearGradient(0, 0, 0, horizon);
    sky.addColorStop(0, "#1d4e8f");
    sky.addColorStop(1, "#4f9ad8");
    draw.fillStyle = sky;
    draw.fillRect(0, 0, 512, horizon);
    const ground = draw.createLinearGradient(0, horizon, 0, 1536);
    ground.addColorStop(0, "#8a5a2b");
    ground.addColorStop(1, "#3c2510");
    draw.fillStyle = ground;
    draw.fillRect(0, horizon, 512, horizon);
    draw.fillStyle = "#fff";
    draw.fillRect(0, horizon - 4, 512, 8);
    draw.font = "bold 30px Arial";
    draw.textAlign = "center";
    draw.textBaseline = "middle";
    for (let degrees = -60; degrees <= 60; degrees += 5) {
        if (!degrees) continue;
        const y = horizon - degrees * PITCH_SCALE * pixels;
        const half = degrees % 10 ? 30 : 68;
        draw.fillRect(256 - half, y - 2.5, half * 2, 5);
        if (degrees % 10 === 0) {
            draw.fillText(String(Math.abs(degrees)), 256 - half - 28, y);
            draw.fillText(String(Math.abs(degrees)), 256 + half + 28, y);
        }
    }
    return colorTexture(canvas);
}

/** Outer ring with the bank scale; it rotates together with the horizon. */
function bankRing(): Dial {
    const dial = new Dial(null);
    const draw = dial.draw;
    draw.fillStyle = "#4f9ad8";
    draw.fillRect(0, 0, 512, 256);
    draw.fillStyle = "#6f461f";
    draw.fillRect(0, 256, 512, 256);
    dial.tick(90, 190, 256, 6);
    dial.tick(-90, 190, 256, 6);
    for (const angle of [10, 20, 30, 60]) {
        dial.tick(angle, 205, angle % 30 ? 232 : 250, angle % 30 ? 6 : 10);
        dial.tick(-angle, 205, angle % 30 ? 232 : 250, angle % 30 ? 6 : 10);
    }
    for (const angle of [-45, 0, 45]) {
        const [x, y] = dial.point(angle, 208);
        draw.fillStyle = "#fff";
        draw.beginPath();
        draw.moveTo(x, y);
        draw.lineTo(...dial.point(angle - 4, 246));
        draw.lineTo(...dial.point(angle + 4, 246));
        draw.fill();
    }
    return dial;
}

export function createAttitude(context: PanelContext): Updater {
    const [x, y] = [at.COLUMN_CENTER, at.ROW_TOP];
    const { group, materials } = context;

    const cardGeometry = new CircleGeometry(CARD_RADIUS, 64);
    const card = mesh(cardGeometry, backlitMaterial(context, cardTexture()), [x, y, -0.7948]);
    const ring = mesh(
        new RingGeometry(CARD_RADIUS, RADIUS, 64),
        backlitMaterial(context, colorTexture(bankRing().canvas)),
        [x, y, -0.7946]
    );
    // RingGeometry UVs span the outer radius, matching the square dial canvas.
    group.add(card, ring);

    const symbol = (points: [number, number][]) =>
        group.add(mesh(flatShape(points), materials.needleOrange, [x, y, -0.792]));
    const u = RADIUS / 100;
    symbol([
        [-52 * u, u * 2],
        [-18 * u, u * 2],
        [-18 * u, -10 * u],
        [-23 * u, -10 * u],
        [-23 * u, -3 * u],
        [-52 * u, -3 * u],
    ]);
    symbol([
        [52 * u, u * 2],
        [52 * u, -3 * u],
        [23 * u, -3 * u],
        [23 * u, -10 * u],
        [18 * u, -10 * u],
        [18 * u, u * 2],
    ]);
    symbol([
        [-3 * u, 0],
        [0, -3 * u],
        [3 * u, 0],
        [0, 3 * u],
    ]);
    symbol([
        [0, 79 * u],
        [-6 * u, 66 * u],
        [6 * u, 66 * u],
    ]);
    bezel(context, x, y, RADIUS);

    const gyro = new Gyro();
    const positions = cardGeometry.getAttribute("position");
    const uv = cardGeometry.getAttribute("uv");
    return ({ state, delta }) => {
        gyro.update(state, delta);
        const topple = gyro.topple;
        const pitch = Math.min(60, Math.max(-60, state.pitch)) - topple * 14;
        const bank = ((state.bank + topple * 28) * Math.PI) / 180;
        const cos = Math.cos(bank);
        const sin = Math.sin(bank);
        for (let i = 0; i < positions.count; i++) {
            const localX = positions.getX(i);
            const localY = positions.getY(i);
            // Sample with the inverse rotation: a right bank turns the card counter-clockwise.
            const cardX = cos * localX + sin * localY;
            const cardY = -sin * localX + cos * localY + pitch * PITCH_SCALE;
            uv.setXY(i, 0.5 + cardX / CARD_WIDTH, 0.5 + cardY / CARD_HEIGHT);
        }
        uv.needsUpdate = true;
        ring.rotation.z = bank;
    };
}
