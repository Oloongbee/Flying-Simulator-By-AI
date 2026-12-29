/** Control effectiveness estimated from the airframe data, so that gains follow speed and type. */
import type { AircraftSpec, AircraftState } from "../core/types";
import { A320 } from "../physics/aircraft/a320";
import { A380 } from "../physics/aircraft/a380";
import { B747 } from "../physics/aircraft/b747";
import { F16 } from "../physics/aircraft/f16";
import { KING_AIR_350 } from "../physics/aircraft/kingair350";
import type { TransportData } from "../physics/transport/data";

export const DEGREES = Math.PI / 180;
export const KNOT = 0.514444;
export const GRAVITY = 9.80665;
/** Elevator travel of the transport airframes (src/physics/transport/airframe.ts). */
const ELEVATOR_TRAVEL = 25 * DEGREES;

export const clamp = (value: number, low: number, high: number) =>
    Math.max(low, Math.min(high, value));
/** Moves `value` towards `target` by at most `step`. */
export const approach = (value: number, target: number, step: number) =>
    value + clamp(target - value, -step, step);

const DATA: Partial<Record<AircraftSpec["id"], TransportData>> = {
    a320: A320,
    b747: B747,
    a380: A380,
    f16: F16,
    kingair350: KING_AIR_350,
};

export class Plant {
    /** True airspeed, m/s (floored so that divisions stay bounded). */
    speed = 80;
    /** Angular acceleration per unit of control, rad/s². */
    pitch = 0.3;
    roll = 0.5;
    yaw = 0.2;
    /** Pitch acceleration per unit of elevator trim. */
    trim = 0.2;
    /** Natural roll damping, 1/s. */
    rollDamping = 1;
    private readonly data: TransportData;

    constructor(private readonly spec: AircraftSpec) {
        this.data = DATA[spec.id] ?? A320;
    }

    update(aircraft: AircraftState): this {
        const { aero, wingArea, span, chord, inertiaMass } = this.data;
        const speed = Math.max(aircraft.trueAirspeed * KNOT, 45);
        const indicated = Math.max(aircraft.indicatedAirspeed, 80) * KNOT;
        const pressure = 0.5 * 1.225 * indicated * indicated;
        const density = Math.min(1.225, (2 * pressure) / (speed * speed));
        const scale = this.spec.typicalMass / inertiaMass;
        const force = pressure * wingArea;
        const inertiaPitch = this.data.inertiaPitch * scale;
        const inertiaRoll = this.data.inertiaRoll * scale;
        const elevator = ELEVATOR_TRAVEL / (1 + (speed / aero.elevatorLimitSpeed) ** 2);
        const rudder = 1 / (1 + (speed / aero.rudderLimitSpeed) ** 2);
        this.speed = speed;
        this.pitch = (force * chord * -aero.momentByElevator * elevator) / inertiaPitch;
        this.trim = (force * chord * aero.momentByTrim) / inertiaPitch;
        this.roll = (force * span * aero.rollByAileron) / inertiaRoll;
        this.yaw = (force * span * aero.yawByRudder * rudder) / (this.data.inertiaYaw * scale);
        this.rollDamping =
            (-0.25 * density * speed * wingArea * span * span * aero.rollByRollRate) / inertiaRoll;
        return this;
    }

    /** Rudder that balances the yawing moment of the engine thrusts; positive is right. */
    asymmetricRudder(aircraft: AircraftState): number {
        const scale = this.spec.typicalMass / this.data.inertiaMass;
        let moment = 0;
        aircraft.engines.forEach((engine, index) => {
            moment += (this.data.enginePositions[index]?.[0] ?? 0) * engine.thrust;
        });
        return clamp(moment / (this.data.inertiaYaw * scale) / this.yaw, -1, 1);
    }

    /** Moves a rudder trim towards that balance with a lag of `seconds`. */
    followAsymmetry(trim: number, aircraft: AircraftState, seconds: number, delta: number): number {
        const wanted = this.asymmetricRudder(aircraft);
        return trim + (wanted - trim) * Math.min(1, delta / seconds);
    }

    /** Angle of attack of the stall in degrees at the present flap angle. */
    stallAlpha(flapAngle: number): number {
        const list = this.data.aero.detents;
        let index = 1;
        while (index < list.length - 1 && list[index].degrees < flapAngle) index++;
        const low = list[index - 1];
        const high = list[index];
        const blend = clamp((flapAngle - low.degrees) / (high.degrees - low.degrees), 0, 1);
        const zero = low.liftAtZero + (high.liftAtZero - low.liftAtZero) * blend;
        const maximum = low.liftMaximum + (high.liftMaximum - low.liftMaximum) * blend;
        return (maximum - zero) / this.data.aero.liftSlope / DEGREES + 0.045 / DEGREES;
    }
}
