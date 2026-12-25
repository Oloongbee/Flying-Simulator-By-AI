/** Heading indicator and course deviation indicator: the two rotating card instruments. */
import { CircleGeometry, Mesh } from "three";
import type { Updater } from "./flight-instruments";
import { backlitMaterial, bezel, clamp, Dial, faceMesh, needle, PanelContext } from "./gauge";
import { approach } from "./gauge";
import { flatShape, mesh } from "./geometry";
import { Gyro } from "./gyro";
import * as at from "./layout";
import { colorTexture } from "./textures";

const RADIUS = at.DIAL_RADIUS;
const TO_RADIANS = Math.PI / 180;

function compassCard(dial: Dial, size: number): void {
    for (let degrees = 0; degrees < 360; degrees += 5) {
        dial.tick(degrees, degrees % 10 ? 218 : 204, 238, degrees % 10 ? 4 : 6);
    }
    const names: Record<number, string> = { 0: "N", 90: "E", 180: "S", 270: "W" };
    for (let degrees = 0; degrees < 360; degrees += 30) {
        const [x, y] = dial.point(degrees, 168);
        dial.draw.save();
        dial.draw.translate(x, y);
        dial.draw.rotate(degrees * TO_RADIANS);
        dial.text(names[degrees] ?? String(degrees / 10), 0, 0, names[degrees] ? size * 1.2 : size);
        dial.draw.restore();
    }
}

function cardMesh(context: PanelContext, dial: Dial, x: number, y: number, radius: number): Mesh {
    const card = mesh(
        new CircleGeometry(radius, 48),
        backlitMaterial(context, colorTexture(dial.canvas)),
        [x, y, -0.7945]
    );
    context.group.add(card);
    return card;
}

export function createHeading(context: PanelContext): Updater {
    const [x, y] = [at.COLUMN_CENTER, at.ROW_BOTTOM];
    faceMesh(context, new Dial(), x, y, RADIUS);
    const dial = new Dial();
    compassCard(dial, 46);
    const card = cardMesh(context, dial, x, y, RADIUS * 0.97);
    const bug = mesh(
        flatShape([
            [-0.005, RADIUS * 0.97],
            [-0.005, RADIUS * 0.82],
            [-0.0022, RADIUS * 0.82],
            [0, RADIUS * 0.89],
            [0.0022, RADIUS * 0.82],
            [0.005, RADIUS * 0.82],
            [0.005, RADIUS * 0.97],
        ]),
        context.materials.needleOrange,
        [0, 0, 0.001]
    );
    card.add(bug);

    // Fixed aircraft silhouette and lubber line.
    const u = RADIUS / 100;
    context.group.add(
        mesh(
            flatShape([
                [-2 * u, 34 * u],
                [2 * u, 34 * u],
                [4 * u, 8 * u],
                [30 * u, 4 * u],
                [30 * u, -3 * u],
                [4 * u, -2 * u],
                [2 * u, -22 * u],
                [13 * u, -26 * u],
                [13 * u, -31 * u],
                [-13 * u, -31 * u],
                [-13 * u, -26 * u],
                [-2 * u, -22 * u],
                [-4 * u, -2 * u],
                [-30 * u, -3 * u],
                [-30 * u, 4 * u],
                [-4 * u, 8 * u],
            ]),
            context.materials.needle,
            [x, y, -0.7925]
        ),
        mesh(
            flatShape([
                [-1 * u, 100 * u],
                [-1 * u, 78 * u],
                [1 * u, 78 * u],
                [1 * u, 100 * u],
            ]),
            context.materials.needleOrange,
            [x, y, -0.7918]
        )
    );
    bezel(context, x, y, RADIUS);

    const gyro = new Gyro();
    let drift = 0;
    return ({ state, instruments, delta }) => {
        gyro.update(state, delta);
        drift += gyro.topple * delta * 4;
        card.rotation.z = (state.heading + drift) * TO_RADIANS;
        bug.rotation.z = -instruments.headingBug * TO_RADIANS;
    };
}

export function createCourseIndicator(context: PanelContext): Updater {
    const [x, y] = [at.COLUMN_NAVIGATION, at.ROW_TOP];
    faceMesh(context, new Dial(), x, y, RADIUS);
    const ringDial = new Dial();
    compassCard(ringDial, 38);
    const ring = cardMesh(context, ringDial, x, y, RADIUS * 0.97);

    const center = new Dial();
    const draw = center.draw;
    draw.fillStyle = "#fff";
    for (let step = -5; step <= 5; step++) {
        if (!step) continue;
        for (const [dotX, dotY] of [
            [256 + step * 42, 256],
            [256, 256 + step * 42],
        ]) {
            draw.beginPath();
            draw.arc(dotX, dotY, 8, 0, Math.PI * 2);
            draw.fill();
        }
    }
    center.arc(0, 360, 34, 6, "#fff");
    center.text("NAV", 160, 160, 34);
    center.text("GS", 352, 160, 34);
    cardMesh(context, center, x, y, RADIUS * 0.66).position.z = -0.7938;

    const localizer = needle(context, x, y, RADIUS * 0.56, 0.0022, { tail: RADIUS * 0.56 });
    const glideSlope = needle(context, x, y, RADIUS * 0.56, 0.0022, {
        tail: RADIUS * 0.56,
        depth: 0.0006,
    });
    glideSlope.rotation.z = -Math.PI / 2;
    const flag = (offsetX: number, offsetY: number) => {
        const result = mesh(
            flatShape([
                [-0.0065, -0.0035],
                [0.0065, -0.0035],
                [0.0065, 0.0035],
                [-0.0065, 0.0035],
            ]),
            context.materials.red,
            [x + offsetX, y + offsetY, -0.791]
        );
        context.group.add(result);
        return result;
    };
    const navigationFlag = flag(-0.015, -0.013);
    const glideFlag = flag(0.015, -0.013);
    // Fixed course index at twelve o'clock.
    context.group.add(
        mesh(
            flatShape([
                [0, RADIUS * 0.8],
                [-0.004, RADIUS],
                [0.004, RADIUS],
            ]),
            context.materials.needleOrange,
            [x, y, -0.7915]
        )
    );
    bezel(context, x, y, RADIUS);

    let lateral = 0;
    let vertical = 0;
    const travel = RADIUS * 0.66 * (210 / 256);
    return ({ state, instruments, navigation, delta }) => {
        const powered = state.busVoltage > 10;
        const localizerValid = powered && navigation.localizerValid;
        const glideValid = powered && navigation.glideSlopeValid;
        lateral = approach(
            lateral,
            localizerValid ? clamp(navigation.localizerDeflection, -1, 1) : 0,
            delta,
            0.3
        );
        vertical = approach(
            vertical,
            glideValid ? clamp(navigation.glideSlopeDeflection, -1, 1) : 0,
            delta,
            0.3
        );
        localizer.position.x = x + lateral * travel;
        glideSlope.position.y = y + vertical * travel;
        ring.rotation.z = instruments.course * TO_RADIANS;
        navigationFlag.visible = !localizerValid;
        glideFlag.visible = !glideValid;
    };
}
