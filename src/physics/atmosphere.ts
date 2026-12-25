/** International Standard Atmosphere and airspeed conversions. */
import { KNOT } from "./c172-data";

export const SEA_LEVEL_DENSITY = 1.225;
export const SEA_LEVEL_PRESSURE = 101325;
export const SEA_LEVEL_TEMPERATURE = 288.15;
const LAPSE_RATE = 0.0065;
const GAS_CONSTANT = 287.053;
const EXPONENT = 5.25588;

export function temperatureAt(altitude: number): number {
    return SEA_LEVEL_TEMPERATURE - LAPSE_RATE * Math.min(altitude, 11000);
}

export function pressureAt(altitude: number): number {
    return SEA_LEVEL_PRESSURE * (temperatureAt(altitude) / SEA_LEVEL_TEMPERATURE) ** EXPONENT;
}

export function densityAt(altitude: number): number {
    return pressureAt(altitude) / (GAS_CONSTANT * temperatureAt(altitude));
}

/** Calibrated airspeed (m/s) from true airspeed (m/s) through dynamic pressure. */
export function calibratedFromTrue(trueSpeed: number, density: number): number {
    return trueSpeed * Math.sqrt(density / SEA_LEVEL_DENSITY);
}

export function trueFromCalibrated(calibrated: number, density: number): number {
    return calibrated * Math.sqrt(SEA_LEVEL_DENSITY / density);
}

/** Handbook position error: [indicated, calibrated] pairs in knots. */
const POSITION_ERROR: [number, number][][] = [
    [
        [0, 0],
        [50, 56],
        [60, 62],
        [70, 70],
        [80, 78],
        [90, 87],
        [100, 97],
        [110, 107],
        [120, 117],
        [130, 126],
        [140, 135],
    ],
    [
        [0, 0],
        [40, 51],
        [50, 57],
        [60, 63],
        [70, 71],
        [80, 80],
        [90, 89],
    ],
    [
        [0, 0],
        [40, 50],
        [50, 56],
        [60, 63],
        [70, 72],
        [80, 81],
    ],
];
const FLAP_POINTS = [0, 10, 30];

function interpolate(table: [number, number][], value: number, from: 0 | 1): number {
    const to = from === 0 ? 1 : 0;
    let index = 1;
    while (index < table.length - 1 && table[index][from] < value) index++;
    const low = table[index - 1];
    const high = table[index];
    return low[to] + ((value - low[from]) * (high[to] - low[to])) / (high[from] - low[from]);
}

function convert(knots: number, flapAngle: number, from: 0 | 1): number {
    const upper = flapAngle <= 10 ? 1 : 2;
    const blend = Math.min(
        1,
        Math.max(
            0,
            (flapAngle - FLAP_POINTS[upper - 1]) / (FLAP_POINTS[upper] - FLAP_POINTS[upper - 1])
        )
    );
    const low = interpolate(POSITION_ERROR[upper - 1], knots, from);
    const high = interpolate(POSITION_ERROR[upper], knots, from);
    return Math.max(0, low + (high - low) * blend);
}

/** Knots calibrated to knots indicated. */
export function indicatedFromCalibrated(calibratedKnots: number, flapAngle: number): number {
    return convert(calibratedKnots, flapAngle, 1);
}

export function calibratedFromIndicated(indicatedKnots: number, flapAngle: number): number {
    return convert(indicatedKnots, flapAngle, 0);
}

export function metresPerSecondToKnots(speed: number): number {
    return speed / KNOT;
}
