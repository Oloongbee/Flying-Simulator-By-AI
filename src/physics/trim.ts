/** Solves angle of attack and elevator trim for steady wings-level flight. */
import type { Aerodynamics, AeroInput } from "./aerodynamics";
import { GRAVITY, TAIL, WING } from "./c172-data";

export interface TrimResult {
    pitch: number;
    climbAngle: number;
    elevatorTrim: number;
    downwash: number;
}

export function solveTrim(
    aerodynamics: Aerodynamics,
    mass: number,
    speed: number,
    density: number,
    flapAngle: number,
    thrust: number,
    shaftTorque: number
): TrimResult {
    const input: AeroInput = {
        u: speed,
        v: 0,
        w: 0,
        p: 0,
        q: 0,
        r: 0,
        leftGust: { u: 0, w: 0 },
        rightGust: { u: 0, w: 0 },
        density,
        flapAngle,
        aileron: 0,
        elevator: 0,
        rudder: 0,
        thrust,
        shaftTorque,
        wingHeight: 100,
    };
    let alpha = 0.05;
    let elevator = 0;
    let climbAngle = 0;
    const weight = mass * GRAVITY;
    const evaluate = (angle: number, deflection: number) => {
        input.u = speed * Math.cos(angle);
        input.w = speed * Math.sin(angle);
        input.elevator = deflection;
        aerodynamics.reset();
        const loads = aerodynamics.compute(input, 0);
        const cosine = Math.cos(angle);
        const sine = Math.sin(angle);
        return {
            lift: loads.forward * sine - loads.down * cosine,
            along: loads.forward * cosine + loads.down * sine,
            pitch: loads.pitch,
        };
    };
    for (let iteration = 0; iteration < 12; iteration++) {
        const base = evaluate(alpha, elevator);
        climbAngle = Math.asin(Math.max(-0.3, Math.min(0.3, base.along / weight)));
        const liftError = base.lift - weight * Math.cos(climbAngle);
        const byAlpha = evaluate(alpha + 0.005, elevator);
        const byElevator = evaluate(alpha, elevator + 0.005);
        const a = (byAlpha.lift - base.lift) / 0.005;
        const b = (byElevator.lift - base.lift) / 0.005;
        const c = (byAlpha.pitch - base.pitch) / 0.005;
        const d = (byElevator.pitch - base.pitch) / 0.005;
        const determinant = a * d - b * c;
        alpha -= (liftError * d - b * base.pitch) / determinant;
        elevator -= (a * base.pitch - liftError * c) / determinant;
        alpha = Math.max(-0.15, Math.min(0.28, alpha));
    }
    return {
        pitch: alpha + climbAngle,
        climbAngle,
        elevatorTrim: -elevator / TAIL.trimTravel,
        downwash: TAIL.downwash * (alpha + WING.liftAtZero / WING.liftSlope),
    };
}
