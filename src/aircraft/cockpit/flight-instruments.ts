/** The standard six: airspeed, attitude, altimeter, turn coordinator, heading, vertical speed. */
import type { CockpitUpdate } from "../../core/types";
import { createAttitude } from "./attitude";
import {
    approach,
    bezel,
    clamp,
    Dial,
    faceMesh,
    hub,
    needle,
    PanelContext,
    setAngle,
} from "./gauge";
import { flatShape, mesh } from "./geometry";
import { createHeading } from "./heading";
import * as at from "./layout";
import { colorTexture, createCanvas } from "./textures";
import { MeshBasicMaterial, PlaneGeometry, SphereGeometry } from "three";

export type Updater = (update: CockpitUpdate) => void;

const RADIUS = at.DIAL_RADIUS;

function airspeedAngle(knots: number): number {
    if (knots <= 40) return Math.max(0, knots) * 0.75;
    return 30 + ((Math.min(knots, 200) - 40) / 160) * 295;
}

function createAirspeed(context: PanelContext): Updater {
    const [x, y] = [at.COLUMN_LEFT, at.ROW_TOP];
    const dial = new Dial();
    const arc = (from: number, to: number, radius: number, width: number, color: string) =>
        dial.arc(airspeedAngle(from), airspeedAngle(to), radius, width, color);
    arc(48, 129, 224, 22, "#17a34a");
    arc(129, 163, 224, 22, "#f2c318");
    arc(40, 85, 205, 14, "#f4f4f0");
    dial.tick(airspeedAngle(163), 188, 240, 11, "#e11d1d");
    for (let knots = 40; knots <= 200; knots += 5) {
        dial.tick(airspeedAngle(knots), knots % 10 ? 214 : 200, 236, knots % 10 ? 4 : 7);
        if (knots % 20 === 0) dial.number(String(knots), airspeedAngle(knots), 156, 52);
    }
    dial.text("AIRSPEED", 256, 178, 28);
    dial.text("KNOTS", 256, 338, 28);
    faceMesh(context, dial, x, y, RADIUS);
    const pointer = needle(context, x, y, RADIUS * 0.9, 0.0042);
    hub(context, x, y, 0.0055);
    bezel(context, x, y, RADIUS);
    return ({ state }) => setAngle(pointer, airspeedAngle(state.indicatedAirspeed));
}

function createAltimeter(context: PanelContext): Updater {
    const [x, y] = [at.COLUMN_RIGHT, at.ROW_TOP];
    const dial = new Dial();
    for (let step = 0; step < 50; step++) {
        const major = step % 5 === 0;
        dial.tick(step * 7.2, major ? 200 : 214, 238, major ? 8 : 4);
    }
    for (let digit = 0; digit < 10; digit++) dial.number(String(digit), digit * 36, 165, 60);
    dial.text("ALT", 256, 170, 34);
    dial.text("100 FEET", 205, 325, 20);
    dial.draw.fillStyle = "#000";
    dial.draw.fillRect(300, 232, 108, 48);
    faceMesh(context, dial, x, y, RADIUS);

    // Barometric window: a small separate canvas so only the digits are redrawn.
    const [canvas, painter] = createCanvas(128, 56);
    const texture = colorTexture(canvas);
    const windowMesh = mesh(
        new PlaneGeometry(RADIUS * 0.4, RADIUS * 0.175),
        new MeshBasicMaterial({ map: texture, color: 0xd0d0d0 }),
        [x + RADIUS * 0.383, y, -0.7943]
    );
    context.group.add(windowMesh);
    let shownSetting = 0;

    const tenThousands = needle(context, x, y, RADIUS * 0.93, 0.0016, { depth: -0.0006, tail: 0 });
    const thousands = needle(context, x, y, RADIUS * 0.55, 0.0065, { depth: 0 });
    const hundreds = needle(context, x, y, RADIUS * 0.9, 0.0032, { depth: 0.0006 });
    hub(context, x, y, 0.005);
    bezel(context, x, y, RADIUS);
    return ({ state, instruments }) => {
        const setting = instruments.altimeterSetting;
        const feet = state.altitude * 3.28084 + (setting - 29.92) * 1000;
        setAngle(hundreds, (feet / 1000) * 360);
        setAngle(thousands, (feet / 10000) * 360);
        setAngle(tenThousands, (feet / 100000) * 360);
        if (Math.abs(setting - shownSetting) > 0.001) {
            shownSetting = setting;
            painter.fillStyle = "#000";
            painter.fillRect(0, 0, 128, 56);
            painter.fillStyle = "#fff";
            painter.font = "bold 44px Arial";
            painter.textAlign = "center";
            painter.textBaseline = "middle";
            painter.fillText(setting.toFixed(2), 64, 30);
            texture.needsUpdate = true;
        }
    };
}

function createTurnCoordinator(context: PanelContext): Updater {
    const [x, y] = [at.COLUMN_LEFT, at.ROW_BOTTOM];
    const dial = new Dial();
    for (const angle of [-110, -90, 90, 110]) dial.tick(angle, 185, 232, 11);
    dial.text("L", 70, 372, 42);
    dial.text("R", 442, 372, 42);
    dial.text("TURN COORDINATOR", 256, 120, 24);
    dial.text("2 MIN", 256, 445, 28);
    dial.text("NO PITCH INFORMATION", 256, 318, 18);
    // Inclinometer tube.
    dial.draw.strokeStyle = "#d8d4c0";
    dial.draw.lineWidth = 58;
    dial.draw.lineCap = "round";
    dial.draw.beginPath();
    dial.draw.arc(256, -10, 395, Math.PI * 0.39, Math.PI * 0.61);
    dial.draw.stroke();
    for (const side of [-30, 30]) {
        dial.draw.fillStyle = "#111";
        dial.draw.fillRect(256 + side - 3, 356, 6, 58);
    }
    faceMesh(context, dial, x, y, RADIUS);
    const airplane = mesh(
        flatShape([
            [-0.031, -0.001],
            [-0.004, 0.0016],
            [-0.0035, 0.004],
            [-0.0009, 0.005],
            [-0.0009, 0.012],
            [0.0009, 0.012],
            [0.0009, 0.005],
            [0.0035, 0.004],
            [0.004, 0.0016],
            [0.031, -0.001],
            [0.031, -0.0026],
            [0.004, -0.003],
            [0, -0.0048],
            [-0.004, -0.003],
            [-0.031, -0.0026],
        ]),
        context.materials.needle,
        [x, y, -0.7922]
    );
    context.group.add(airplane);
    const ball = mesh(new SphereGeometry(0.0041, 16, 10), context.materials.bezel);
    ball.scale.z = 0.4;
    context.group.add(ball);
    bezel(context, x, y, RADIUS);
    let tilt = 0;
    let ballPosition = 0;
    return ({ state, delta }) => {
        const powered = state.busVoltage > 10;
        const rollRate = (-state.angularVelocity.z * 180) / Math.PI;
        const target = powered ? clamp(((state.turnRate + rollRate * 0.4) / 3) * 20, -35, 35) : 0;
        tilt = approach(tilt, target, delta, powered ? 0.35 : 3);
        airplane.rotation.z = (-tilt * Math.PI) / 180;
        ballPosition = approach(
            ballPosition,
            clamp(state.lateralAcceleration * 5, -1, 1),
            delta,
            0.25
        );
        // The tube centre line is an arc of radius 395 px around canvas point (256, -10).
        const angle = ballPosition * 0.3;
        const scale = RADIUS / 256;
        ball.position.set(
            x + Math.sin(angle) * 395 * scale,
            y + (256 - (-10 + Math.cos(angle) * 395)) * scale,
            -0.7925
        );
    };
}

function createVerticalSpeed(context: PanelContext): Updater {
    const [x, y] = [at.COLUMN_RIGHT, at.ROW_BOTTOM];
    const angleFor = (feetPerMinute: number) => 270 + (feetPerMinute / 2000) * 172;
    const dial = new Dial();
    for (let value = -2000; value <= 2000; value += 100) {
        const major = value % 500 === 0;
        dial.tick(angleFor(value), major ? 200 : 216, 238, major ? 8 : 4);
        if (major && value !== -2000) {
            dial.number(String(Math.abs(value) / 100), angleFor(value), 164, 52);
        }
    }
    dial.text("VERTICAL SPEED", 292, 205, 23);
    dial.text("100 FEET PER MIN", 292, 307, 20);
    dial.text("UP", 140, 185, 28);
    dial.text("DN", 140, 327, 28);
    faceMesh(context, dial, x, y, RADIUS);
    const pointer = needle(context, x, y, RADIUS * 0.88, 0.0042);
    hub(context, x, y, 0.0055);
    bezel(context, x, y, RADIUS);
    let lagged = 0;
    return ({ state, delta }) => {
        lagged = approach(lagged, state.verticalSpeed, delta, 3);
        setAngle(pointer, angleFor(clamp(lagged, -2000, 2000)));
    };
}

export function createFlightInstruments(context: PanelContext): Updater[] {
    return [
        createAirspeed(context),
        createAttitude(context),
        createAltimeter(context),
        createTurnCoordinator(context),
        createHeading(context),
        createVerticalSpeed(context),
    ];
}
