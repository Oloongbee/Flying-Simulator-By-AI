/** Strip model of the long wing plus derivatives for tail and fin. */
import type { AirData } from "../airframe";
import { AERO, GLIDER, STRIPS } from "./data";

export interface GliderSurfaces {
    /** Cockpit controls, -1 … 1. */
    elevator: number;
    aileron: number;
    rudder: number;
    trim: number;
    /** 0 … 1 air brake extension. */
    brake: number;
}

export interface GliderLoads {
    forward: number;
    right: number;
    down: number;
    roll: number;
    pitch: number;
    yaw: number;
}

export function liftCoefficient(angle: number): number {
    const { liftSlope, stallKnee, stallPeak } = AERO;
    const size = Math.abs(angle);
    const sign = Math.sign(angle);
    // The inverted stall comes earlier.
    const shift = angle < 0 ? 0.08 : 0;
    const knee = stallKnee - shift;
    const peak = stallPeak - shift;
    if (size <= knee) return liftSlope * angle;
    const bend = liftSlope / (2 * (peak - knee));
    const top = Math.min(size, peak) - knee;
    const highest = liftSlope * (knee + top) - bend * top * top;
    if (size <= peak) return sign * highest;
    const separated = 1.1 * Math.sin(2 * Math.min(size, Math.PI / 2));
    const blend = Math.min(1, (size - peak) / 0.09);
    return sign * (highest + (separated - highest) * blend);
}

export class GliderAerodynamics {
    /** Body angle of attack, radians. */
    alpha = 0;
    /** Angles at which the buffet starts and the wing stalls, body axes. */
    readonly stallAlpha = AERO.stallPeak - AERO.incidence;
    readonly warningAlpha = AERO.stallKnee - AERO.incidence - 0.02;
    private readonly loads: GliderLoads = {
        forward: 0,
        right: 0,
        down: 0,
        roll: 0,
        pitch: 0,
        yaw: 0,
    };

    compute(air: AirData, surfaces: GliderSurfaces): GliderLoads {
        const { u, v, w, p, q, r, density } = air;
        const loads = this.loads;
        loads.forward = loads.right = loads.down = loads.roll = loads.yaw = 0;
        const speed = Math.max(1, Math.hypot(u, v, w));
        this.alpha = speed > 2 ? Math.atan2(w, u) : 0;
        const beta = speed > 2 ? Math.asin(v / speed) : 0;
        for (const side of [-1, 1]) {
            const gust = side < 0 ? air.leftGust : air.rightGust;
            for (const strip of STRIPS) {
                const y = side * strip.y;
                const forward = u + gust.u - r * y;
                const down = w + gust.w + p * y + side * v * AERO.dihedral;
                const local = Math.hypot(forward, down);
                if (local < 0.5) continue;
                const angle = Math.atan2(down, forward);
                const effective = angle + AERO.incidence + strip.twist;
                let lift = liftCoefficient(effective);
                lift -= side * surfaces.aileron * strip.aileron * AERO.aileronLift;
                if (strip.aileron === 0) lift -= surfaces.brake * AERO.brakeLiftLoss;
                const separated = Math.max(0, Math.abs(effective) - AERO.stallPeak);
                const drag =
                    AERO.cd0 +
                    AERO.induced * lift * lift +
                    AERO.highLiftDrag * Math.max(0, lift - AERO.highLift) ** 2 +
                    1.6 * Math.sin(Math.min(separated, 1.2));
                const pressure = 0.5 * density * local * local * strip.area;
                const cos = forward / local;
                const sin = down / local;
                const forceForward = pressure * (lift * sin - drag * cos);
                const forceDown = pressure * (-lift * cos - drag * sin);
                loads.forward += forceForward;
                loads.down += forceDown;
                loads.roll += y * forceDown;
                loads.yaw -= y * forceForward;
            }
        }
        const pressure = 0.5 * density * speed * speed * GLIDER.wingArea;
        const extra = surfaces.brake * AERO.brakeDrag + 0.25 * beta * beta;
        loads.forward -= pressure * extra * (u / speed);
        loads.down -= pressure * extra * (w / speed);
        loads.right =
            pressure * (AERO.sideForce * beta + AERO.rudderSideForce * surfaces.rudder) -
            pressure * extra * (v / speed);
        const chordRate = (q * GLIDER.chord) / (2 * speed);
        const spanRate = (r * GLIDER.span) / (2 * speed);
        const beyond = Math.max(0, this.alpha - this.stallAlpha);
        const pitch =
            AERO.pitchZero +
            AERO.pitchStability * this.alpha +
            AERO.pitchDamping * chordRate +
            AERO.elevatorPower * surfaces.elevator +
            AERO.trimPower * surfaces.trim -
            1.6 * beyond;
        loads.pitch = pressure * GLIDER.chord * pitch;
        const yaw =
            AERO.weathercock * beta +
            AERO.yawDamping * spanRate +
            AERO.rudderPower * surfaces.rudder +
            AERO.adverseYaw * surfaces.aileron;
        loads.yaw += pressure * GLIDER.span * yaw;
        return loads;
    }
}

/** Angle of attack, drag over lift and trim of a steady glide at `speed` m/s true. */
export function steadyGlide(speed: number, density: number, weight: number, brake = 0) {
    const pressure = 0.5 * density * speed * speed * GLIDER.wingArea;
    let angle = 0;
    let ratio = 0.03;
    for (let iteration = 0; iteration < 4; iteration++) {
        const lift = (weight * Math.cos(Math.atan(ratio))) / pressure;
        angle = lift / AERO.liftSlope - AERO.incidence + brake * AERO.brakeLiftLoss * 0.11;
        const drag =
            AERO.cd0 +
            AERO.induced * lift * lift +
            AERO.highLiftDrag * Math.max(0, lift - AERO.highLift) ** 2 +
            brake * AERO.brakeDrag;
        ratio = drag / lift;
    }
    const trim = -(AERO.pitchZero + AERO.pitchStability * angle) / AERO.trimPower;
    return { angle, ratio, trim };
}
