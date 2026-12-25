/** Tachometer, engine and electrical gauges, clock. */
import type { CockpitUpdate } from "../../core/types";
import type { Updater } from "./flight-instruments";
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
import * as at from "./layout";

interface Scale {
    name: string;
    min: number;
    max: number;
    labels: string[];
    /** [from, to, color] in scale units. */
    bands?: [number, number, string][];
    value: (update: CockpitUpdate) => number;
    electric?: boolean;
}

/** Two needle gauge: the left scale sweeps the left half, the right scale the right half. */
function dualGauge(
    context: PanelContext,
    x: number,
    y: number,
    title: string,
    left: Scale,
    right: Scale
): Updater {
    const radius = at.SMALL_RADIUS;
    const dial = new Dial();
    const updaters = [left, right].map((scale, index) => {
        const side = index ? 1 : -1;
        const angleFor = (value: number) =>
            side * (140 - clamp((value - scale.min) / (scale.max - scale.min), 0, 1) * 100);
        for (const [from, to, color] of scale.bands ?? []) {
            const ends = [angleFor(from), angleFor(to)].sort((first, second) => first - second);
            dial.arc(ends[0], ends[1], 222, 26, color);
        }
        for (let step = 0; step <= 4; step++) {
            const angle = angleFor(scale.min + ((scale.max - scale.min) * step) / 4);
            dial.tick(angle, 196, 236, 10);
        }
        scale.labels.forEach((label, position) => {
            const value =
                scale.min + ((scale.max - scale.min) * position) / (scale.labels.length - 1);
            dial.number(label, angleFor(value), 148, 50);
        });
        dial.text(scale.name, 256 + side * 80, 440, 40);
        // Each pointer is mounted off centre towards its own side of the dial.
        const pointer = needle(context, x, y, radius * 0.86, 0.003, {
            tail: 0,
            depth: index * 0.0005,
        });
        let shown = scale.min;
        return (update: CockpitUpdate) => {
            const powered = !scale.electric || update.state.busVoltage > 10;
            shown = approach(shown, powered ? scale.value(update) : scale.min, update.delta, 0.5);
            setAngle(pointer, angleFor(shown));
        };
    });
    dial.text(title, 256, 70, 46);
    faceMesh(context, dial, x, y, radius);
    hub(context, x, y, 0.0038);
    bezel(context, x, y, radius);
    return (update) => {
        for (const updater of updaters) updater(update);
    };
}

function createTachometer(context: PanelContext): Updater {
    const [x, y] = [at.COLUMN_NAVIGATION, at.ROW_BOTTOM];
    const radius = at.DIAL_RADIUS;
    const angleFor = (rpm: number) => -130 + (clamp(rpm, 0, 3500) / 3500) * 260;
    const dial = new Dial();
    dial.arc(angleFor(2100), angleFor(2700), 224, 24, "#17a34a");
    for (let rpm = 0; rpm <= 3500; rpm += 100) {
        dial.tick(angleFor(rpm), rpm % 500 ? 214 : 196, 236, rpm % 500 ? 4 : 8);
        if (rpm % 500 === 0) dial.number(String(rpm / 100), angleFor(rpm), 154, 50);
    }
    dial.tick(angleFor(2700), 188, 242, 12, "#e11d1d");
    dial.text("RPM", 256, 180, 36);
    dial.text("x100", 256, 340, 28);
    faceMesh(context, dial, x, y, radius);
    const pointer = needle(context, x, y, radius * 0.88, 0.0042);
    hub(context, x, y, 0.0055);
    bezel(context, x, y, radius);
    let shown = 0;
    return ({ state, delta }) => {
        shown = approach(shown, state.engine.revolutionsPerMinute, delta, 0.15);
        setAngle(pointer, angleFor(shown));
    };
}

function createClock(context: PanelContext): Updater {
    const [x, y] = [at.SMALL_LEFT, at.SMALL_ROWS[0]];
    const radius = at.SMALL_RADIUS;
    const dial = new Dial();
    for (let minute = 0; minute < 60; minute++) {
        dial.tick(minute * 6, minute % 5 ? 222 : 200, 240, minute % 5 ? 5 : 12);
    }
    for (let hour = 3; hour <= 12; hour += 3) dial.number(String(hour), hour * 30, 150, 66);
    dial.text("QUARTZ", 256, 340, 30);
    faceMesh(context, dial, x, y, radius);
    const hours = needle(context, x, y, radius * 0.5, 0.003);
    const minutes = needle(context, x, y, radius * 0.8, 0.002, { depth: 0.0004 });
    const seconds = needle(context, x, y, radius * 0.85, 0.0007, {
        depth: 0.0008,
        material: context.materials.needleOrange,
    });
    bezel(context, x, y, radius);
    const now = new Date();
    const startSeconds = now.getHours() * 3600 + now.getMinutes() * 60 + now.getSeconds();
    return ({ state }) => {
        const time = startSeconds + state.time;
        setAngle(hours, (time / 43200) * 360);
        setAngle(minutes, (time / 3600) * 360);
        setAngle(seconds, Math.floor(time % 60) * 6);
    };
}

export function createEngineInstruments(context: PanelContext): Updater[] {
    const [left, right] = [at.SMALL_LEFT, at.SMALL_RIGHT];
    const [top, middle, bottom] = at.SMALL_ROWS;
    const green = "#17a34a";
    const red = "#e11d1d";
    const fuel = (name: string, value: Scale["value"]): Scale => ({
        name,
        min: 0,
        max: 26,
        labels: ["0", "13", "26"],
        bands: [
            [0, 3, red],
            [3, 26, green],
        ],
        value,
        electric: true,
    });
    return [
        createTachometer(context),
        createClock(context),
        dualGauge(
            context,
            right,
            top,
            "VOLT AMP",
            {
                name: "V",
                min: 0,
                max: 32,
                labels: ["0", "16", "32"],
                value: (u) => u.state.busVoltage,
            },
            {
                name: "A",
                min: -60,
                max: 60,
                labels: ["-", "0", "+"],
                value: (u) => u.state.batteryCurrent,
            }
        ),
        dualGauge(
            context,
            left,
            middle,
            "FUEL GAL",
            fuel("L", (u) => u.state.fuelLeft),
            fuel("R", (u) => u.state.fuelRight)
        ),
        dualGauge(
            context,
            right,
            middle,
            "OIL",
            {
                name: "°F",
                min: 75,
                max: 250,
                labels: ["75", "", "250"],
                bands: [[100, 245, green]],
                value: (u) => u.state.engine.oilTemperature,
                electric: true,
            },
            {
                name: "PSI",
                min: 0,
                max: 115,
                labels: ["0", "", "115"],
                bands: [
                    [0, 20, red],
                    [50, 90, green],
                ],
                value: (u) => u.state.engine.oilPressure,
                electric: true,
            }
        ),
        dualGauge(
            context,
            left,
            bottom,
            "EGT  FF",
            {
                name: "EGT",
                min: 700,
                max: 1700,
                labels: ["", "", ""],
                value: (u) => u.state.engine.exhaustGasTemperature,
                electric: true,
            },
            {
                name: "GPH",
                min: 0,
                max: 20,
                labels: ["0", "10", "20"],
                bands: [[0, 12, green]],
                value: (u) => u.state.engine.fuelFlow,
                electric: true,
            }
        ),
        dualGauge(
            context,
            right,
            bottom,
            "VAC",
            {
                name: "inHg",
                min: 3,
                max: 7,
                labels: ["3", "5", "7"],
                bands: [[4.5, 5.5, green]],
                value: (u) => clamp(u.state.engine.revolutionsPerMinute / 200, 0, 5),
            },
            {
                name: "LOAD",
                min: 0,
                max: 100,
                labels: ["0", "50", "100"],
                value: (u) => u.state.engine.powerFraction * 100,
                electric: true,
            }
        ),
    ];
}
