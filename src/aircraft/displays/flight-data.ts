/** Values derived from the flight state that several screens show. Updated in place. */
import type { CockpitUpdate } from "../../core/types";

export const FEET_PER_METRE = 3.28084;
export const METRES_PER_NM = 1852;
export const KILOGRAMS_PER_GALLON = 3.04;
export const POUNDS_PER_GALLON = 6.7;

export interface FlightData {
    altitudeFeet: number;
    radioFeet: number;
    /** Knots change expected within ten seconds. */
    speedTrend: number;
    /** Upper speed limit for the present configuration. */
    speedLimit: number;
    /** Estimated 1 g stall speed times the square root of the load factor. */
    stallSpeed: number;
    lowestSelectable: number;
    /** Direction the wind blows from, degrees, and knots. */
    windFrom: number;
    windSpeed: number;
    overspeed: boolean;
    stall: boolean;
    previousSpeed: number;
    previousTime: number;
}

export const createFlightData = (): FlightData => ({
    altitudeFeet: 0,
    radioFeet: 0,
    speedTrend: 0,
    speedLimit: 999,
    stallSpeed: 0,
    lowestSelectable: 0,
    windFrom: 0,
    windSpeed: 0,
    overspeed: false,
    stall: false,
    previousSpeed: 0,
    previousTime: Number.NaN,
});

export function flapSpeedLimit(update: CockpitUpdate): number {
    const angle = update.state.flapAngle;
    if (angle < 0.5) return Number.POSITIVE_INFINITY;
    const detents = update.spec.flapDetents;
    for (let i = 0; i < detents.length; i++) {
        if (detents[i].degrees >= angle - 0.5) {
            return detents[i].maximumSpeed ?? Number.POSITIVE_INFINITY;
        }
    }
    return detents[detents.length - 1].maximumSpeed ?? Number.POSITIVE_INFINITY;
}

export function refreshFlightData(data: FlightData, update: CockpitUpdate): void {
    const { state, spec } = update;
    const { speeds } = spec;
    const speed = state.indicatedAirspeed;
    data.altitudeFeet = state.altitude * FEET_PER_METRE;
    data.radioFeet = Math.max(0, state.heightAboveGround * FEET_PER_METRE);

    const step = state.time - data.previousTime;
    if (step > 0 && step < 1) {
        const trend = ((speed - data.previousSpeed) / step) * 10;
        data.speedTrend += (trend - data.speedTrend) * Math.min(1, step * 2);
    } else if (step !== 0) {
        data.speedTrend = 0;
    }
    data.previousSpeed = speed;
    data.previousTime = state.time;

    let limit = Math.min(speeds.neverExceed, flapSpeedLimit(update));
    if (speeds.maximumMach && state.mach > 0.2) {
        limit = Math.min(limit, (speed * speeds.maximumMach) / state.mach);
    }
    if (speeds.maximumGearExtended && spec.retractableGear && state.gearPosition > 0.02) {
        limit = Math.min(limit, speeds.maximumGearExtended);
    }
    data.speedLimit = limit;

    const clean = speeds.minimumClean * (spec.engineKind === "turbofan" ? 0.72 : 0.83);
    const landing = speeds.final / 1.3;
    const fraction = Math.min(1, state.flapAngle / Math.max(1, spec.flaps.landing));
    const load = Math.min(2, Math.max(0.7, state.loadFactor));
    data.stallSpeed = (clean + (landing - clean) * Math.sqrt(fraction)) * Math.sqrt(load);
    data.lowestSelectable = data.stallSpeed * 1.23;

    const heading = (state.heading * Math.PI) / 180;
    const track = (state.track * Math.PI) / 180;
    const east = state.groundSpeed * Math.sin(track) - state.trueAirspeed * Math.sin(heading);
    const north = state.groundSpeed * Math.cos(track) - state.trueAirspeed * Math.cos(heading);
    data.windSpeed = state.onGround ? 0 : Math.hypot(east, north);
    data.windFrom = ((Math.atan2(-east, -north) * 180) / Math.PI + 360) % 360;

    data.overspeed = speed > limit + 4;
    data.stall = !state.onGround && (state.stalled || state.stallWarning > 0.3);
}
