/** Angle of attack, trim and flight path for steady wings-level flight at a given thrust. */
import type { AirData, TrimSolution } from "../airframe";
import { TransportAerodynamics, type Configuration } from "./aerodynamics";
import type { TransportData } from "./data";

export interface TransportTrimInput {
    speed: number;
    density: number;
    mach: number;
    flapAngle: number;
    gear: number;
    weight: number;
    thrust: number;
    /** Pitching moment of the thrust line, nose up positive. */
    thrustMoment: number;
}

export function solveTransportTrim(data: TransportData, input: TransportTrimInput): TrimSolution {
    const aerodynamics = new TransportAerodynamics(data);
    const { speed, weight, thrust, thrustMoment } = input;
    const air: AirData = {
        u: speed,
        v: 0,
        w: 0,
        p: 0,
        q: 0,
        r: 0,
        leftGust: { u: 0, w: 0 },
        rightGust: { u: 0, w: 0 },
        density: input.density,
        height: 1000,
    };
    const config: Configuration = {
        flapAngle: input.flapAngle,
        gear: input.gear,
        spoiler: 0,
        elevator: 0,
        trim: 0,
        aileron: 0,
        rudder: 0,
        mach: input.mach,
    };
    const evaluate = (alpha: number, trim: number) => {
        air.u = speed * Math.cos(alpha);
        air.w = speed * Math.sin(alpha);
        config.trim = trim;
        aerodynamics.reset();
        const loads = aerodynamics.compute(air, config, 0);
        const cosine = Math.cos(alpha);
        const sine = Math.sin(alpha);
        const forward = loads.forward + thrust;
        return {
            lift: forward * sine - loads.down * cosine,
            along: forward * cosine + loads.down * sine,
            pitch: loads.pitch + thrustMoment,
        };
    };
    let alpha = 0.05;
    let trim = 0;
    let climbAngle = 0;
    for (let iteration = 0; iteration < 20; iteration++) {
        const base = evaluate(alpha, trim);
        climbAngle = Math.asin(Math.max(-0.35, Math.min(0.35, base.along / weight)));
        const liftError = base.lift - weight * Math.cos(climbAngle);
        const byAlpha = evaluate(alpha + 0.004, trim);
        const byTrim = evaluate(alpha, trim + 0.02);
        const a = (byAlpha.lift - base.lift) / 0.004;
        const b = (byTrim.lift - base.lift) / 0.02;
        const c = (byAlpha.pitch - base.pitch) / 0.004;
        const d = (byTrim.pitch - base.pitch) / 0.02;
        const determinant = a * d - b * c;
        if (Math.abs(determinant) < 1e-3) break;
        const change = (liftError * d - b * base.pitch) / determinant;
        alpha -= Math.max(-0.05, Math.min(0.05, change));
        trim -= (a * base.pitch - liftError * c) / determinant;
        alpha = Math.max(-0.15, Math.min(0.4, alpha));
        trim = Math.max(-1.5, Math.min(1.5, trim));
    }
    return { pitch: alpha + climbAngle, climbAngle, elevatorTrim: trim };
}
