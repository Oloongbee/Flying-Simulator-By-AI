/** Strip-theory wing, tailplane, fin and fuselage. All vectors in forward / right / down axes. */
import {
    AIRCRAFT,
    FIN,
    FLAP_TABLE,
    FUSELAGE,
    PROPELLER,
    SPIN,
    TAIL,
    WING,
    WING_STRIPS,
} from "./c172-data";

export interface AeroInput {
    /** Velocity relative to the air at the CG: forward, right, down. */
    u: number;
    v: number;
    w: number;
    /** Roll, pitch and yaw rates. */
    p: number;
    q: number;
    r: number;
    /** Extra relative velocity of each wing half caused by gusts. */
    leftGust: { u: number; w: number };
    rightGust: { u: number; w: number };
    density: number;
    flapAngle: number;
    /** -1 … 1, positive rolls right. */
    aileron: number;
    /** Elevator deflection including trim, radians, positive trailing edge down. */
    elevator: number;
    /** Rudder deflection, radians, positive trailing edge right. */
    rudder: number;
    thrust: number;
    shaftTorque: number;
    /** Height of the wing above the ground. */
    wingHeight: number;
}

export interface Loads {
    forward: number;
    right: number;
    down: number;
    roll: number;
    pitch: number;
    yaw: number;
}

function clamp01(value: number): number {
    return value < 0 ? 0 : value > 1 ? 1 : value;
}

function sigmoid(value: number): number {
    return 1 / (1 + Math.exp(-value));
}

function flapValue(table: number[], angle: number): number {
    const position = Math.min(3, Math.max(0, angle / 10));
    const index = Math.min(2, Math.floor(position));
    return table[index] + (table[index + 1] - table[index]) * (position - index);
}

/** Symmetric lifting surface with a soft stall, used by both tail surfaces. */
function surfaceLift(angle: number, slope: number, stall: number, deflectionLift: number): number {
    const stalled = sigmoid((Math.abs(angle) - stall) / 0.03);
    const attached = slope * angle + deflectionLift;
    const plate = 1.1 * Math.sin(2 * angle) + deflectionLift * 0.35;
    return attached * (1 - stalled) + plate * stalled;
}

export class Aerodynamics {
    readonly loads: Loads = { forward: 0, right: 0, down: 0, roll: 0, pitch: 0, yaw: 0 };
    /** Largest local angle minus local stall angle on the inboard strips, radians. */
    stallMargin = -1;
    /** 0 … 1 average separation of the inboard strips. */
    separation = 0;
    private downwashAngle = 0;
    private readonly stripStalled = Array.from({ length: 8 }, () => false);

    reset(downwashAngle = 0): void {
        this.downwashAngle = downwashAngle;
        this.stripStalled.fill(false);
        this.stallMargin = -1;
        this.separation = 0;
    }

    private add(x: number, y: number, z: number, fx: number, fy: number, fz: number): void {
        const loads = this.loads;
        loads.forward += fx;
        loads.right += fy;
        loads.down += fz;
        loads.roll += y * fz - z * fy;
        loads.pitch += z * fx - x * fz;
        loads.yaw += x * fy - y * fx;
    }

    compute(input: AeroInput, delta: number): Loads {
        const loads = this.loads;
        loads.forward = loads.right = loads.down = loads.roll = loads.pitch = loads.yaw = 0;
        const { u, v, w, r, density } = input;
        const speed = Math.sqrt(u * u + v * v + w * w);
        const beta =
            speed > 1 ? Math.asin(Math.max(-1, Math.min(1, v / speed))) * clamp01(speed / 6) : 0;
        const alpha = Math.atan2(w, Math.max(u, 1)) * clamp01(speed / 6);
        const heightRatio = (16 * Math.max(0.5, input.wingHeight)) / AIRCRAFT.wingSpan;
        const groundFactor = heightRatio ** 2 / (1 + heightRatio ** 2);

        const liftCoefficient = this.wing(input, beta, groundFactor);
        this.tail(input, speed, alpha, groundFactor, delta);

        const pressure = 0.5 * density * speed * speed;
        const reference = pressure * AIRCRAFT.wingArea;
        const span = AIRCRAFT.wingSpan;
        const rateScale = span / (2 * Math.max(speed, 15));

        if (speed > 0.1) {
            const parasite = pressure * FUSELAGE.parasiteDragArea;
            const cross =
                pressure * FUSELAGE.crossflowArea * Math.sin(beta) * Math.abs(Math.sin(beta));
            loads.forward -= (parasite * u) / speed;
            loads.right -= (parasite * v) / speed + cross * 0.5;
            loads.down -= (parasite * w) / speed;
        }
        loads.right += reference * FUSELAGE.sideForceSlope * Math.sin(beta);
        loads.yaw +=
            reference *
            span *
            (FUSELAGE.yawMomentSlope * Math.sin(beta) * Math.cos(beta) +
                FUSELAGE.yawDamping * r * rateScale -
                WING.adverseYaw * input.aileron * liftCoefficient);
        loads.roll += reference * span * WING.riggingRoll;
        // The centre of pressure of a separated wing moves aft, so a deep stall pitches down.
        loads.pitch -=
            reference *
            AIRCRAFT.chord *
            this.separation *
            WING.separatedMoment *
            Math.max(0, alpha - WING.stallAngle);
        loads.pitch +=
            reference *
            AIRCRAFT.chord *
            (WING.momentAtZero +
                flapValue(FLAP_TABLE.moment, input.flapAngle) +
                FUSELAGE.pitchMomentSlope * Math.sin(alpha) * Math.cos(alpha));

        // Autorotation of a stalled, yawing wing held in with back stick. Strip theory alone
        // under-predicts it, so it is modelled as a moment following the yaw rate.
        const held = this.separation * clamp01((-input.elevator - 0.1) / 0.3);
        if (held > 0) {
            // The pedal picks the direction; the term saturates, then opposes, near the target rate.
            const driven = Math.tanh((r + SPIN.rudderBias * input.rudder) / 0.35);
            const spin = held * (driven - r / SPIN.rate);
            loads.yaw += reference * span * SPIN.yawMoment * spin;
            loads.roll += reference * span * SPIN.rollMoment * spin;
        }

        // Propeller side effects: thrust line, torque reaction, P-factor and swirl on the fin.
        loads.forward += input.thrust;
        loads.pitch += input.thrust * PROPELLER.height;
        // The rotating slipstream pushes on the wing roots and returns part of the torque reaction.
        loads.roll -= input.shaftTorque * (1 - PROPELLER.swirlRecovery * clamp01(speed / 20));
        loads.yaw -=
            PROPELLER.pFactor * Math.max(0, input.thrust) * Math.sin(alpha) * PROPELLER.diameter;
        loads.yaw -= PROPELLER.swirl * Math.max(0, input.shaftTorque) * clamp01(speed / 8 + 0.3);
        return loads;
    }

    private wing(input: AeroInput, beta: number, groundFactor: number): number {
        const { u, v, w, p, r, density, flapAngle } = input;
        const flapLift = flapValue(FLAP_TABLE.lift, flapAngle);
        const flapShift = flapValue(FLAP_TABLE.stallShift, flapAngle);
        const flapDrag = flapValue(FLAP_TABLE.drag, flapAngle) / 0.54;
        const groundLift = 1 + 0.08 * (1 - groundFactor);
        const sideways = clamp01(Math.hypot(u, v, w) / 8);
        let totalLift = 0;
        let margin = -1;
        let separation = 0;

        for (let index = 0; index < 8; index++) {
            const strip = WING_STRIPS[index >> 1];
            const side = index & 1 ? 1 : -1;
            const gust = side > 0 ? input.rightGust : input.leftGust;
            const y = side * strip.span;
            const localU = u + gust.u - r * y;
            const localW = w + gust.w + p * y * WING.rollRateFactor;
            const speedSquared = localU * localU + localW * localW;
            if (speedSquared < 0.01) continue;
            const localSpeed = Math.sqrt(speedSquared);
            const angle =
                Math.atan2(localW, localU) +
                strip.incidence +
                side * WING.dihedralEffect * beta * sideways;

            const aileronAngle = strip.aileron
                ? -side * input.aileron * WING.aileronTravel * WING.aileronEffectiveness
                : 0;
            const flap = strip.flapped ? flapLift : 0;
            let stallAngle = WING.stallAngle + (strip.flapped ? flapShift : 0) - 0.4 * aileronAngle;
            if (this.stripStalled[index]) stallAngle -= WING.stallHysteresis;
            const positive = sigmoid((angle - stallAngle) / WING.stallSharpness);
            const negative = sigmoid((WING.negativeStallAngle - angle) / WING.stallSharpness);
            const separated = Math.min(1, positive + negative);
            this.stripStalled[index] = separated > 0.5;

            const attached = WING.liftAtZero + flap + WING.liftSlope * angle;
            const plate = 1.1 * Math.sin(2 * angle) + flap * 0.45;
            const lift =
                (attached * (1 - separated) +
                    plate * separated +
                    WING.liftSlope * aileronAngle * (1 - 0.8 * separated)) *
                groundLift;
            const sine = Math.sin(angle);
            const drag =
                WING.profileDrag +
                (strip.flapped ? flapDrag : 0) +
                WING.inducedFactor * lift * lift * groundFactor * (1 - separated) +
                separated * 1.8 * sine * sine +
                (strip.aileron ? 0.02 * Math.abs(aileronAngle) : 0);

            const force = 0.5 * density * speedSquared * strip.area;
            const forward = (force * (lift * localW - drag * localU)) / localSpeed;
            const down = (force * (-lift * localU - drag * localW)) / localSpeed;
            // The quarter chord sits at the CG station, so strips add no pitching arm.
            this.loads.forward += forward;
            this.loads.down += down;
            this.loads.roll += y * down;
            this.loads.yaw -= y * forward;
            totalLift += lift * strip.area;
            if (index < 4) {
                margin = Math.max(
                    margin,
                    angle - (WING.stallAngle + (strip.flapped ? flapShift : 0))
                );
                separation += separated * 0.25;
            }
        }
        this.stallMargin = margin;
        this.separation = separation;
        return totalLift / AIRCRAFT.wingArea;
    }

    private tail(
        input: AeroInput,
        speed: number,
        alpha: number,
        groundFactor: number,
        delta: number
    ): void {
        const { u, v, w, p, q, r, density } = input;
        const discArea = (Math.PI * PROPELLER.diameter ** 2) / 4;
        const axial = Math.max(0, u);
        const slipstream =
            Math.sqrt(axial * axial + (2 * Math.max(0, input.thrust)) / (density * discArea)) -
            axial;

        const target =
            TAIL.downwash *
            Math.max(-0.2, Math.min(0.3, alpha + WING.liftAtZero / WING.liftSlope)) *
            (0.5 + 0.5 * groundFactor);
        const rate = delta > 0 ? Math.min(1, (delta * Math.max(speed, 5)) / TAIL.arm) : 1;
        this.downwashAngle += (target - this.downwashAngle) * rate;
        const flapDownwash = 0.0009 * input.flapAngle;

        const tailU = u + slipstream * TAIL.slipstreamFraction;
        const tailW = w + q * TAIL.arm;
        const tailSpeed = Math.hypot(tailU, tailW);
        if (tailSpeed > 0.1) {
            const angle =
                Math.atan2(tailW, tailU) + TAIL.incidence - this.downwashAngle - flapDownwash;
            const lift =
                surfaceLift(
                    angle,
                    TAIL.liftSlope,
                    TAIL.stallAngle,
                    TAIL.liftSlope * TAIL.effectiveness * input.elevator
                ) *
                0.5 *
                density *
                tailSpeed *
                tailSpeed *
                TAIL.area;
            this.add(
                -TAIL.arm,
                0,
                TAIL.height,
                (lift * tailW) / tailSpeed,
                0,
                (-lift * tailU) / tailSpeed
            );
        }

        const finU = u + slipstream * FIN.slipstreamFraction;
        const finV = v - r * FIN.arm - p * FIN.height;
        const finSpeed = Math.hypot(finU, finV);
        if (finSpeed > 0.1) {
            const angle = Math.atan2(finV, finU);
            const force =
                surfaceLift(
                    angle,
                    FIN.liftSlope,
                    FIN.stallAngle,
                    FIN.liftSlope * (FIN.effectiveness * input.rudder + FIN.offset)
                ) *
                0.5 *
                density *
                finSpeed *
                finSpeed *
                FIN.area;
            this.add(
                -FIN.arm,
                0,
                FIN.height,
                (force * finV) / finSpeed,
                (-force * finU) / finSpeed,
                0
            );
        }
    }
}
