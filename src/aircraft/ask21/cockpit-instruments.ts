// Gauges of the front panel: ASI, altimeter, two variometers, g meter, compass, slip ball, radio.
import { CircleGeometry, Mesh, MeshBasicMaterial, PlaneGeometry, SphereGeometry } from "three";
import type { Updater } from "../cockpit/flight-instruments";
import {
    approach,
    backlitMaterial,
    bezel,
    clamp,
    Dial,
    faceMesh,
    hub,
    needle,
    setAngle,
    type PanelContext,
} from "../cockpit/gauge";
import { box, mesh, tube, type Triple } from "../cockpit/geometry";
import { colorTexture, createCanvas } from "../cockpit/textures";

const KMH_PER_KNOT = 1.852;
const RADIUS = 0.056;
const SMALL = 0.045;

function airspeedAngle(kmh: number): number {
    if (kmh <= 40) return Math.max(0, kmh) * 0.5;
    return 20 + ((Math.min(kmh, 300) - 40) / 260) * 320;
}

function createAirspeed(context: PanelContext, x: number, y: number): Updater {
    const radius = 0.062;
    const dial = new Dial();
    const arc = (from: number, to: number, color: string) =>
        dial.arc(airspeedAngle(from), airspeedAngle(to), 228, 20, color);
    arc(72, 180, "#17a34a");
    arc(180, 280, "#f2c318");
    dial.tick(airspeedAngle(280), 196, 244, 12, "#e11d1d");
    for (let kmh = 40; kmh <= 300; kmh += 10) {
        const major = kmh % 20 === 0;
        dial.tick(airspeedAngle(kmh), major ? 204 : 216, 238, major ? 7 : 4);
        if (kmh % 40 === 0) dial.number(String(kmh), airspeedAngle(kmh), 170, 46);
    }
    // Approach speed: the yellow triangle outside the scale.
    const draw = dial.draw;
    draw.fillStyle = "#ffd21e";
    draw.beginPath();
    draw.moveTo(...dial.point(airspeedAngle(100), 214));
    draw.lineTo(...dial.point(airspeedAngle(100) - 5, 252));
    draw.lineTo(...dial.point(airspeedAngle(100) + 5, 252));
    draw.fill();
    for (let knots = 40; knots <= 140; knots += 20) {
        const angle = airspeedAngle(knots * KMH_PER_KNOT);
        dial.tick(angle, 126, 138, 4, "#8fd0ff");
        const [px, py] = dial.point(angle, 108);
        dial.text(String(knots), px, py, 26, "#8fd0ff");
    }
    dial.text("km/h", 256, 198, 32);
    dial.text("kt", 256, 314, 24, "#8fd0ff");
    faceMesh(context, dial, x, y, radius);
    const pointer = needle(context, x, y, radius * 0.9, 0.0044);
    hub(context, x, y, 0.0055);
    bezel(context, x, y, radius);
    return ({ state }) => setAngle(pointer, airspeedAngle(state.indicatedAirspeed * KMH_PER_KNOT));
}

function createAltimeter(context: PanelContext, x: number, y: number): Updater {
    const dial = new Dial();
    for (let step = 0; step < 50; step++) {
        const major = step % 5 === 0;
        dial.tick(step * 7.2, major ? 200 : 214, 238, major ? 8 : 4);
    }
    for (let digit = 0; digit < 10; digit++) dial.number(String(digit), digit * 36, 165, 60);
    dial.text("ALT  m", 256, 180, 32);
    dial.text("×100", 256, 330, 26);
    faceMesh(context, dial, x, y, RADIUS);
    const thousands = needle(context, x, y, RADIUS * 0.55, 0.0065);
    const hundreds = needle(context, x, y, RADIUS * 0.9, 0.0032, { depth: 0.0006 });
    hub(context, x, y, 0.005);
    bezel(context, x, y, RADIUS);
    return ({ state, instruments }) => {
        const metres = state.altitude + (instruments.altimeterSetting - 29.92) * 304.8;
        setAngle(hundreds, (metres / 1000) * 360);
        setAngle(thousands, (metres / 10000) * 360);
    };
}

/** Both variometers: zero at nine o'clock, climb clockwise, ±5 m/s. */
function variometerFace(title: string, subtitle: string): Dial {
    const dial = new Dial();
    for (let half = -10; half <= 10; half++) {
        const major = half % 2 === 0;
        dial.tick(270 + half * 15, major ? 196 : 214, 238, major ? 9 : 4);
    }
    for (let value = -5; value <= 5; value++) {
        if (value !== 0 && value % 2 === 0) continue;
        dial.number(String(Math.abs(value)), 270 + value * 30, 160, 52);
    }
    dial.arc(270, 420, 232, 10, "#17a34a");
    dial.text("▲", 150, 190, 30);
    dial.text("▼", 150, 326, 30);
    dial.text(title, 292, 214, 36);
    dial.text(subtitle, 292, 300, 30);
    return dial;
}

function createVariometers(context: PanelContext, mechanical: Triple, electric: Triple): Updater[] {
    const build = ([x, y, radius]: Triple, dial: Dial) => {
        faceMesh(context, dial, x, y, radius);
        const pointer = needle(context, x, y, radius * 0.88, 0.0038);
        hub(context, x, y, 0.005);
        bezel(context, x, y, radius);
        return pointer;
    };
    const climbNeedle = build(mechanical, variometerFace("VARIO", "m/s"));
    const energyNeedle = build(electric, variometerFace("电动 TE", "m/s"));
    const angle = (value: number) => 270 + clamp(value, -5.4, 5.4) * 30;
    let climb = 0;
    let energy = 0;
    let lastSpeed: number | null = null;
    return [
        ({ state, delta }) => {
            climb = approach(climb, state.verticalSpeed * 0.00508, delta, 1.6);
            setAngle(climbNeedle, angle(climb));
        },
        ({ state, delta }) => {
            // Total energy: height gained plus the height bought with speed.
            const speed = state.trueAirspeed * 0.514444;
            const change = lastSpeed === null ? 0 : (speed - lastSpeed) / Math.max(delta, 0.005);
            lastSpeed = speed;
            const exchange = Math.abs(change) > 30 ? 0 : (speed * change) / 9.81;
            const total = state.onGround ? 0 : state.verticalSpeed * 0.00508 + exchange;
            energy = approach(energy, total, delta, 0.7);
            setAngle(energyNeedle, angle(energy));
        },
    ];
}

function createGMeter(context: PanelContext, x: number, y: number): Updater {
    const dial = new Dial();
    const angle = (g: number) => 270 + (clamp(g, -3, 7) - 1) * 33;
    for (let g = -3; g <= 7; g++) {
        dial.tick(angle(g), 200, 238, 8);
        if (g % 2 !== 0) dial.number(String(g), angle(g), 158, 52);
    }
    for (const limit of [-4, 6.5]) dial.tick(angle(limit), 186, 240, 10, "#e11d1d");
    dial.text("g", 330, 256, 56);
    faceMesh(context, dial, x, y, SMALL);
    const highest = needle(context, x, y, SMALL * 0.84, 0.0018, {
        depth: -0.0006,
        material: context.materials.needleOrange,
    });
    const pointer = needle(context, x, y, SMALL * 0.88, 0.0038);
    hub(context, x, y, 0.005);
    bezel(context, x, y, SMALL);
    let shown = 1;
    let peak = 1;
    return ({ state, delta }) => {
        shown = approach(shown, state.loadFactor, delta, 0.1);
        peak = state.time < 1 ? shown : Math.max(peak, shown);
        setAngle(pointer, angle(shown));
        setAngle(highest, angle(peak));
    };
}

/** Compass card seen from above: a flat disc turning under a fixed lubber line. */
function createCompass(context: PanelContext, x: number, y: number): Updater {
    const radius = 0.038;
    const dial = new Dial();
    for (let heading = 0; heading < 360; heading += 10) {
        dial.tick(heading, heading % 30 ? 218 : 204, 242, heading % 30 ? 5 : 9);
    }
    const labels = ["N", "3", "6", "E", "12", "15", "S", "21", "24", "W", "30", "33"];
    labels.forEach((label, i) => {
        const [px, py] = dial.point(i * 30, 160);
        dial.draw.save();
        dial.draw.translate(px, py);
        dial.draw.rotate((i * Math.PI) / 6);
        dial.text(label, 0, 0, 64);
        dial.draw.restore();
    });
    const card = faceMesh(context, dial, x, y, radius);
    context.batch.add(box(0.0025, 0.02, 0.001), context.materials.needleOrange, [
        x,
        y + radius * 0.8,
        -0.7915,
    ]);
    bezel(context, x, y, radius);
    return ({ state }) => {
        card.rotation.z = (state.heading * Math.PI) / 180;
    };
}

function createSlipBall(context: PanelContext, x: number, y: number): Updater {
    const { batch, materials } = context;
    const curve = (t: number): Triple => [x + t * 0.04, y + t * t * 0.008, -0.795];
    batch.add(tube([-1, -0.5, 0, 0.5, 1].map(curve), 0.0075, 24), materials.white);
    for (const side of [-1, 1]) {
        batch.add(box(0.0016, 0.019, 0.003), materials.bezel, [x + side * 0.009, y, -0.7865]);
    }
    const ball = mesh(new SphereGeometry(0.0068, 16, 12), materials.bezel, [x, y, -0.7882]);
    context.group.add(ball);
    let shown = 0;
    return ({ state, delta }) => {
        shown = approach(shown, clamp(state.lateralAcceleration * 6, -0.9, 0.9), delta, 0.15);
        const [px, py] = curve(shown);
        ball.position.set(px, py + 0.001, -0.7868);
    };
}

function createRadio(context: PanelContext, x: number, y: number): Updater {
    const { batch, materials } = context;
    batch.add(box(0.1, 0.05, 0.008, 0.003), materials.plastic, [x, y, -0.798]);
    batch.add(new CircleGeometry(0.008, 16), materials.metal, [x + 0.034, y - 0.008, -0.7935]);
    const [canvas, painter] = createCanvas(128, 48);
    painter.fillStyle = "#08130c";
    painter.fillRect(0, 0, 128, 48);
    painter.fillStyle = "#7dff9d";
    painter.font = "bold 30px Menlo, monospace";
    painter.textAlign = "center";
    painter.textBaseline = "middle";
    painter.fillText("123.500", 64, 26);
    const material = new MeshBasicMaterial({ map: colorTexture(canvas) });
    const screen = mesh(new PlaneGeometry(0.058, 0.022), material, [x - 0.012, y + 0.006, -0.7935]);
    context.group.add(screen);
    return ({ state }) => {
        screen.visible = state.busVoltage > 1;
    };
}

/** Cream placard with the launch speeds, as fitted beside every glider ASI. */
function createPlacard(context: PanelContext, x: number, y: number): void {
    const [canvas, painter] = createCanvas(256, 128);
    painter.fillStyle = "#efe9d6";
    painter.fillRect(0, 0, 256, 128);
    painter.fillStyle = "#1a1a1a";
    painter.font = "bold 30px Arial, Helvetica, sans-serif";
    painter.textAlign = "center";
    ["失速 65 km/h", "进近 100 km/h", "极速 280 km/h"].forEach((line, i) =>
        painter.fillText(line, 128, 36 + i * 38)
    );
    const label: Mesh = mesh(
        new PlaneGeometry(0.066, 0.033),
        backlitMaterial(context, colorTexture(canvas)),
        [x, y, -0.7935]
    );
    context.group.add(label);
}

/** All instruments of the panel, laid out in panel coordinates on `context.group`. */
export function createInstruments(context: PanelContext): Updater[] {
    createPlacard(context, -0.185, -0.075);
    return [
        createAirspeed(context, -0.14, 0.047),
        createAltimeter(context, 0, 0.053),
        ...createVariometers(context, [0.135, 0.05, RADIUS], [-0.095, -0.074, SMALL]),
        createGMeter(context, 0.008, -0.074),
        createSlipBall(context, 0.102, -0.038),
        createRadio(context, 0.102, -0.085),
        createCompass(context, 0.195, -0.038),
    ];
}
