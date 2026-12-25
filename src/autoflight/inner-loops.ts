/** Rate loops shared by the autopilot and the flight control laws. */
import type { AircraftState, ControlInputs } from "../core/types";
import { approach, clamp, DEGREES, GRAVITY, KNOT, type Plant } from "./plant";

/** What the laws and the autopilot need to know about each other, per pilot controls object. */
export interface ControlLink {
    autopilot: boolean;
    /** Last surface commands, the starting point for a bumpless take-over. */
    elevator: number;
    trim: number;
}

const links = new WeakMap<ControlInputs, ControlLink>();

export function controlLink(controls: ControlInputs): ControlLink {
    let link = links.get(controls);
    if (!link) {
        link = { autopilot: false, elevator: controls.elevator, trim: controls.elevatorTrim };
        links.set(controls, link);
    }
    return link;
}

/** Flight path angle against the air mass speed, radians. */
export function pathAngle(aircraft: AircraftState): number {
    const speed = Math.max(aircraft.trueAirspeed * KNOT, 45);
    return Math.asin(clamp(aircraft.velocity.y / speed, -0.5, 0.5));
}

/** Body pitch rate that gives a flight path rate in a coordinated turn. */
export function pitchRateFor(pathRate: number, aircraft: AircraftState, speed: number): number {
    const bank = clamp(aircraft.bank, -67, 67) * DEGREES;
    return pathRate * Math.cos(bank) + (GRAVITY / speed) * Math.sin(bank) * Math.tan(bank);
}

/** Proportional-integral pitch rate loop; the integrator is in elevator units. */
export class PitchLoop {
    integral = 0;

    step(error: number, plant: Plant, delta: number): number {
        const unit = error / plant.pitch;
        this.integral = clamp(this.integral + 2.5 * unit * delta, -1, 1);
        return clamp(this.integral + 2.8 * unit, -1, 1);
    }

    /** Moves the steady part of the elevator into the trim; returns the new trim. */
    offload(trim: number, plant: Plant, delta: number): number {
        const ratio = plant.trim / plant.pitch;
        const wanted = clamp(trim + this.integral / ratio, -1, 1);
        const next = approach(trim, wanted, 0.03 * delta);
        this.integral -= (next - trim) * ratio;
        return next;
    }
}

export class RollLoop {
    integral = 0;

    /** `rate` in rad/s, positive to the right. */
    step(rate: number, aircraft: AircraftState, plant: Plant, delta: number): number {
        const error = rate + aircraft.angularVelocity.z;
        const unit = error / plant.roll;
        this.integral = clamp(this.integral + 0.6 * unit * delta, -0.4, 0.4);
        const forward = (rate * plant.rollDamping) / plant.roll;
        return clamp(this.integral + forward + 2 * unit, -1, 1);
    }
}

/** Yaw damper and turn coordination, in rudder units. */
export function yawDamper(aircraft: AircraftState, plant: Plant): number {
    const coordinated =
        (GRAVITY / plant.speed) *
        Math.sin(clamp(aircraft.bank, -60, 60) * DEGREES) *
        Math.cos(aircraft.pitch * DEGREES);
    const yawRate = -aircraft.angularVelocity.y;
    const sideslip = aircraft.sideslip * DEGREES;
    return clamp((1.6 * (coordinated - yawRate) + 0.9 * sideslip) / plant.yaw, -0.6, 0.6);
}
