/** Whole-aircraft derivative model with a hysteretic stall on each wing. */
import type { AirData } from "../airframe";
import type { Detent, TransportData } from "./data";

export interface Configuration {
    flapAngle: number;
    gear: number;
    /** Effective spoiler extension, already reduced in flight. */
    spoiler: number;
    /** Radians, trailing edge down positive. */
    elevator: number;
    trim: number;
    aileron: number;
    rudder: number;
    mach: number;
}

/** Forces forward / right / down and moments roll / pitch / yaw. */
export interface Loads {
    forward: number;
    right: number;
    down: number;
    roll: number;
    pitch: number;
    yaw: number;
}

const clamp = (value: number, low: number, high: number) => Math.max(low, Math.min(high, value));
const smooth = (value: number) => {
    const t = clamp(value, 0, 1);
    return t * t * (3 - 2 * t);
};
/** Drag coefficient added near and above the speed of sound. */
function compressibility(aero: TransportData["aero"], mach: number): number {
    const wave = aero.waveDrag;
    if (!wave) return Math.min(0.4, 25 * Math.max(0, mach - aero.machCritical) ** 3);
    const rise = smooth((mach - aero.machCritical) / (wave.peakMach - aero.machCritical));
    const fall = smooth((mach - wave.peakMach) / (wave.endMach - wave.peakMach));
    return wave.peak * rise * (1 - (1 - wave.endShare) * fall);
}

const ROUNDING = 0.045;
const STALL_WIDTH = 0.08;
const HYSTERESIS = 0.07;

export class TransportAerodynamics {
    readonly loads: Loads = { forward: 0, right: 0, down: 0, roll: 0, pitch: 0, yaw: 0 };
    /** 0 … 1 per wing: left, right. */
    private readonly separation = [0, 0];
    private readonly detent: Detent;
    private previousAlpha: number | null = null;
    private alphaRate = 0;
    alpha = 0;
    stallAlpha = 0.25;
    warningAlpha = 0.2;

    constructor(private readonly data: TransportData) {
        this.detent = { ...data.aero.detents[0] };
    }

    get stalled(): number {
        return (this.separation[0] + this.separation[1]) / 2;
    }

    reset(): void {
        this.separation[0] = this.separation[1] = 0;
        this.previousAlpha = null;
        this.alphaRate = 0;
    }

    private selectDetent(flapAngle: number): void {
        const list = this.data.aero.detents;
        let index = 1;
        while (index < list.length - 1 && list[index].degrees < flapAngle) index++;
        const low = list[index - 1];
        const high = list[index];
        const blend = clamp((flapAngle - low.degrees) / (high.degrees - low.degrees), 0, 1);
        const mix = (a: number, b: number) => a + (b - a) * blend;
        const detent = this.detent;
        detent.liftAtZero = mix(low.liftAtZero, high.liftAtZero);
        detent.liftMaximum = mix(low.liftMaximum, high.liftMaximum);
        detent.drag = mix(low.drag, high.drag);
        detent.inducedFactor = mix(low.inducedFactor, high.inducedFactor);
        detent.momentAtZero = mix(low.momentAtZero, high.momentAtZero);
    }

    /** Lift coefficient of one wing and how far it is below the unstalled line. */
    private wingLift(side: number, alpha: number, maximum: number, delta: number): number {
        const slope = this.data.aero.liftSlope;
        const zero = this.detent.liftAtZero;
        const stall = this.stallAlpha;
        const current = this.separation[side];
        const beyond = Math.abs(alpha) > 1.3 ? 1 : 0;
        const target = Math.max(
            beyond,
            smooth((alpha - stall + HYSTERESIS * current) / STALL_WIDTH)
        );
        const blend = delta > 0 ? Math.min(1, delta / 0.25) : 1;
        const separation = current + (target - current) * blend;
        this.separation[side] = separation;

        const start = stall - 2 * ROUNDING;
        let attached = zero + slope * Math.min(alpha, stall);
        const over = Math.min(alpha, stall) - start;
        if (over > 0) attached -= (slope * over * over) / (4 * ROUNDING);
        attached = Math.min(attached, maximum);
        const plate = 1.1 * Math.sin(2 * alpha);
        const toPlate = smooth((Math.abs(alpha) - stall - 0.1) / 0.5);
        const stalledLift = 0.74 * maximum * (1 - toPlate) + plate * toPlate;
        let lift = attached + (stalledLift - attached) * separation;
        const negativeStall = -(0.9 + zero) / slope;
        if (alpha < negativeStall) {
            lift += (plate - lift) * smooth((negativeStall - alpha) / 0.12);
        }
        return lift;
    }

    compute(air: AirData, config: Configuration, delta: number): Loads {
        const { data } = this;
        const aero = data.aero;
        const { wingArea: area, span, chord } = data;
        const { u, v, w, density } = air;
        const speed = Math.hypot(u, v, w);
        const safe = Math.max(speed, 1);
        const alpha = speed > 1 ? Math.atan2(w, u) : 0;
        const sinBeta = clamp(v / safe, -1, 1);
        const beta = Math.asin(sinBeta);
        const pressure = 0.5 * density * speed * speed;
        const offset = 0.3 * span;
        const rollRate = air.p + (air.rightGust.w - air.leftGust.w) / (2 * offset);
        const yawRate = air.r - (air.rightGust.u - air.leftGust.u) / (2 * offset);
        this.alpha = alpha;
        this.selectDetent(config.flapAngle);
        const detent = this.detent;

        if (delta > 0 && this.previousAlpha !== null && speed > 30) {
            let change = alpha - this.previousAlpha;
            if (Math.abs(change) > 1) change = 0;
            const rate = clamp(change / delta, -0.5, 0.5);
            this.alphaRate += (rate - this.alphaRate) * Math.min(1, delta / 0.05);
        } else {
            this.alphaRate = 0;
        }
        this.previousAlpha = delta > 0 ? alpha : null;

        const mach = config.mach;
        const loss = aero.machLiftLoss ?? 0.7;
        const maximum = detent.liftMaximum * (1 - clamp(mach - 0.3, 0, 0.5) * loss);
        this.stallAlpha = (maximum - detent.liftAtZero) / aero.liftSlope + ROUNDING;
        this.warningAlpha =
            ((aero.warningFraction ?? 0.9) * maximum - detent.liftAtZero) / aero.liftSlope;
        const local = (span * 0.3) / Math.max(speed, 30);
        const skew = 0.3 * clamp(beta, -0.4, 0.4);
        const leftAlpha = alpha - clamp(rollRate * local, -0.15, 0.15) + skew;
        const rightAlpha = alpha + clamp(rollRate * local, -0.15, 0.15) - skew;
        const left = this.wingLift(0, leftAlpha, maximum, delta);
        const right = this.wingLift(1, rightAlpha, maximum, delta);
        const linear = (angle: number) =>
            detent.liftAtZero + aero.liftSlope * clamp(angle, -0.3, this.stallAlpha);
        const asymmetry =
            (linear(rightAlpha) - right) * this.separation[1] -
            (linear(leftAlpha) - left) * this.separation[0];
        const separated = this.stalled;

        // Ground effect (McCormick): less induced drag and a little more lift.
        const wingHeight = Math.max(0.5, air.height + data.wingY);
        const ratio = (16 * wingHeight) / span;
        const free = (ratio * ratio) / (1 + ratio * ratio);
        const chordwise = chord / (2 * Math.max(speed, 30));
        const elevator = config.elevator / (1 + (speed / aero.elevatorLimitSpeed) ** 2);
        const attachedLift = ((left + right) / 2) * (1 + 0.1 * (1 - free));
        const lift =
            attachedLift +
            aero.liftByRate * clamp(air.q * chordwise, -0.05, 0.05) +
            aero.liftByElevator * elevator -
            aero.liftByTrim * config.trim +
            (aero.gearLift ?? 0) * config.gear * (1 - separated) -
            aero.spoilerLift * config.spoiler * (1 - separated);
        const sine = Math.sin(alpha);
        const drag =
            detent.drag +
            aero.gearDrag * config.gear +
            aero.spoilerDrag * config.spoiler +
            detent.inducedFactor * Math.max(0.5, free) * lift * lift +
            compressibility(aero, mach) +
            separated * 1.3 * sine * sine +
            0.6 * sinBeta * sinBeta;

        // Static terms saturate so that they stay bounded at any attitude.
        const bounded = Math.abs(alpha) > Math.PI / 2 ? 0.45 * sine : clamp(alpha, -0.45, 0.45);
        const pitchCoefficient =
            detent.momentAtZero +
            aero.momentByAlpha * bounded +
            aero.momentByElevator * elevator +
            aero.momentByTrim * config.trim +
            aero.gearMoment * config.gear +
            aero.spoilerMoment * config.spoiler -
            0.25 * separated * smooth((alpha - this.stallAlpha) / 0.2);
        const side = clamp(beta, -0.5, 0.5);
        const rudder = config.rudder / (1 + (speed / aero.rudderLimitSpeed) ** 2);
        const aileron = config.aileron * (1 - 0.6 * separated);
        const flow = 0.25 * density * safe * area;
        const pitchDamping =
            flow *
            chord *
            chord *
            (aero.momentByRate * air.q + aero.momentByAlphaRate * this.alphaRate);
        const rollDamping =
            flow *
            span *
            span *
            (aero.rollByRollRate * (1 - 0.7 * separated) * rollRate + aero.rollByYawRate * yawRate);
        const yawDamping =
            flow * span * span * (aero.yawByYawRate * yawRate + aero.yawByRollRate * rollRate);

        const force = pressure * area;
        const liftForce = force * lift;
        const dragForce = (force * drag) / safe;
        const loads = this.loads;
        loads.forward = liftForce * sine - dragForce * u;
        loads.down = -liftForce * Math.cos(alpha) - dragForce * w;
        loads.right =
            -dragForce * v + force * (aero.sideByBeta * side - aero.sideByRudder * rudder);
        loads.roll =
            force *
                span *
                (aero.rollByBeta * side +
                    aero.rollByAileron * aileron +
                    aero.rollByRudder * rudder +
                    0.15 * asymmetry) +
            rollDamping;
        loads.pitch = force * chord * pitchCoefficient + pitchDamping;
        loads.yaw =
            force *
                span *
                (aero.yawByBeta * side + aero.yawByRudder * rudder + aero.yawByAileron * aileron) +
            yawDamping;
        return loads;
    }
}
