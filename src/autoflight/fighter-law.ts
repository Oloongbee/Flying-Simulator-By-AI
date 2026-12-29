/** F-16 fly-by-wire: load factor in pitch, roll rate in roll, angle of attack gear down. */
import { Vector3 } from "three";
import type { AircraftSpec, AircraftState, ControlInputs } from "../core/types";
import { approach, clamp, DEGREES, GRAVITY, KNOT, type Plant } from "./plant";

const DEAD_ZONE = 0.02;
const HIGHEST_LOAD = 9;
const LOWEST_LOAD = -3;
/** Degrees of angle of attack: clean and gear down, upper and lower. */
const ALPHA_LIMIT = { clean: [25, -10], gear: [16, -5] } as const;
/** Degrees per second. */
const ROLL_RATE = { clean: 240, gear: 100 };
const GEAR_PITCH_RATE = 10;
/** Sideways acceleration full pedal may cause on the runway, in g: the track is only 2.4 m. */
const GROUND_SIDE_LOAD = 0.2;
/** m/s below which the pedals steer the nose wheel directly. */
const TAXI_SPEED = 3;
/** Metres between nose and main wheels. */
const WHEEL_BASE = 3.65;

/** Small deflections are gentle, full travel stays. */
const shape = (stick: number, expo: number) => stick * (1 - expo + expo * stick * stick);
const wrap = (angle: number) => Math.atan2(Math.sin(angle), Math.cos(angle));

export class FighterLaw {
    /** 0 on the ground (direct) … 1 in flight. */
    private airWeight = 0;
    private pitchIntegral = 0;
    private rollIntegral = 0;
    private trim = 0;
    private pathReference = 0;
    private bankReference = 0;
    private previousAlpha = 0;
    private alphaRate = 0;
    private fresh = true;
    private readonly up = new Vector3();
    private readonly right = new Vector3();

    constructor(private readonly spec: AircraftSpec) {}

    reset(aircraft: AircraftState): void {
        this.airWeight = aircraft.onGround ? 0 : 1;
        this.pitchIntegral = this.rollIntegral = 0;
        this.previousAlpha = aircraft.angleOfAttack;
        this.alphaRate = 0;
        this.fresh = true;
        this.capture(aircraft);
    }

    /** Follows the autopilot so that taking over is seamless. */
    follow(aircraft: AircraftState, elevator: number, trim: number): void {
        this.airWeight = aircraft.onGround ? 0 : 1;
        this.pitchIntegral = elevator;
        this.rollIntegral = 0;
        this.trim = trim;
        this.fresh = false;
        this.previousAlpha = aircraft.angleOfAttack;
        this.capture(aircraft);
    }

    private capture(aircraft: AircraftState): void {
        this.pathReference = this.path(aircraft);
        this.bankReference = this.bank(aircraft);
    }

    private path(aircraft: AircraftState): number {
        const speed = Math.max(aircraft.velocity.length(), 45);
        return Math.asin(clamp(aircraft.velocity.y / speed, -1, 1));
    }

    /** Bank from the body axes, radians, right wing down positive; continuous when inverted. */
    private bank(aircraft: AircraftState): number {
        this.up.set(0, 1, 0).applyQuaternion(aircraft.orientation);
        this.right.set(1, 0, 0).applyQuaternion(aircraft.orientation);
        return Math.atan2(-this.right.y, this.up.y);
    }

    apply(
        pilot: ControlInputs,
        aircraft: AircraftState,
        output: ControlInputs,
        plant: Plant,
        delta: number
    ): void {
        if (this.fresh) {
            this.fresh = false;
            this.trim = pilot.elevatorTrim;
        }
        if (delta <= 0) return;
        const rate = (aircraft.angleOfAttack - this.previousAlpha) / delta;
        this.previousAlpha = aircraft.angleOfAttack;
        this.alphaRate += (clamp(rate, -60, 60) - this.alphaRate) * Math.min(1, delta / 0.08);
        const airborne = !aircraft.onGround;
        this.airWeight = approach(this.airWeight, airborne ? 1 : 0, delta / (airborne ? 1.5 : 0.7));
        const direct = this.groundElevator(pilot.elevator, aircraft);
        if (this.airWeight === 0) {
            this.follow(aircraft, direct, pilot.elevatorTrim);
            output.elevator = direct;
            this.steer(pilot, aircraft, output);
            return;
        }
        const weight = this.airWeight;
        let elevator = this.pitch(pilot.elevator, aircraft, plant, delta);
        // Close to the ground the tail still has to be looked after.
        if (aircraft.heightAboveGround < 3) {
            elevator = Math.min(elevator, this.tailGuard(aircraft));
        }
        output.elevator = direct + (elevator - direct) * weight;
        output.elevatorTrim = pilot.elevatorTrim + (this.trim - pilot.elevatorTrim) * weight;
        const aileron = this.roll(pilot.aileron, aircraft, plant, delta);
        output.aileron = pilot.aileron + (aileron - pilot.aileron) * weight;
        const damper = this.yaw(aircraft, plant) * weight;
        output.rudder = clamp(pilot.rudder + damper, -1, 1);
        if (!airborne) this.steer(pilot, aircraft, output);
    }

    /** Beyond walking pace the pedals ask for a yaw rate; the ailerons keep both wheels down. */
    private steer(pilot: ControlInputs, aircraft: AircraftState, output: ControlInputs): void {
        const speed = Math.hypot(aircraft.velocity.x, aircraft.velocity.z);
        const weight = clamp((speed - TAXI_SPEED) / 2, 0, 1);
        if (weight === 0) return;
        // The nose wheel angle at full pedal shrinks with speed, as in the gear data.
        const slow = clamp((18 - speed) / 13, 0, 1);
        const authority = (3 + 29 * slow * slow) * DEGREES;
        const wanted = (pilot.rudder * GROUND_SIDE_LOAD * GRAVITY) / speed;
        const error = wanted + aircraft.angularVelocity.y;
        const angle = ((wanted + 1.5 * error) * WHEEL_BASE) / speed;
        const rudder = clamp(angle / authority + error, -1, 1);
        output.rudder = pilot.rudder + (rudder - pilot.rudder) * weight;
        output.aileron = clamp(output.aileron - 0.08 * aircraft.bank * weight, -1, 1);
    }

    /** Elevator that stops short of the tail strike attitude. */
    private tailGuard(aircraft: AircraftState): number {
        const pitchRate = aircraft.angularVelocity.x / DEGREES;
        const margin = this.spec.attitudes.tailStrike - 1.5 - aircraft.pitch - 0.7 * pitchRate;
        return clamp(0.25 * margin, -1, 1);
    }

    private groundElevator(stick: number, aircraft: AircraftState): number {
        const pitchRate = aircraft.angularVelocity.x / DEGREES;
        let elevator = stick;
        if (stick > 0) elevator = Math.max(0, elevator - 0.06 * Math.max(0, pitchRate - 4));
        return clamp(Math.min(elevator, this.tailGuard(aircraft)), -1, 1);
    }

    private pitch(stick: number, aircraft: AircraftState, plant: Plant, delta: number): number {
        const gear = aircraft.gearPosition;
        const speed = plant.speed;
        const path = this.path(aircraft);
        this.up.set(0, 1, 0).applyQuaternion(aircraft.orientation);
        const upright = this.up.y;
        const level = Math.cos(path) ** 2;
        // Load that keeps the path: compensated to 60 degrees of bank, fading out beyond.
        let hold = upright;
        if (upright >= 0.5) hold = level / upright;
        else if (upright > 0) hold = 4 * upright * level;
        const input = Math.abs(stick) > DEAD_ZONE ? shape(stick, 0.6) : 0;
        let correction = 0;
        if (input !== 0 || upright < 0.5 || Math.abs(path) > 0.6) {
            this.pathReference = path;
        } else {
            correction = clamp(0.8 * (this.pathReference - path), -0.04, 0.04);
        }
        const span = input > 0 ? HIGHEST_LOAD - hold : hold - LOWEST_LOAD;
        const load = clamp(hold + input * span * (1 - gear), LOWEST_LOAD, HIGHEST_LOAD);
        let demand =
            (GRAVITY / speed) * (load - upright) +
            // Pushes on until the load is there; the wing takes most of a second.
            (1 - gear) * input * input * 1.2 * (GRAVITY / speed) * (load - aircraft.loadFactor) +
            correction +
            gear * input * GEAR_PITCH_RATE * DEGREES;
        // Never past the load limit, even when the air does something unexpected.
        demand -= 0.12 * Math.max(0, aircraft.loadFactor - HIGHEST_LOAD - 0.2);
        const pitchRate = aircraft.angularVelocity.x;
        const { clean, gear: down } = ALPHA_LIMIT;
        const bound = (index: 0 | 1) => {
            const limit = clean[index] + (down[index] - clean[index]) * gear;
            const margin = limit - aircraft.angleOfAttack;
            return pitchRate + (2.5 * margin - this.alphaRate) * DEGREES;
        };
        demand = Math.max(Math.min(demand, bound(0)), bound(1));
        const unit = (demand - pitchRate) / plant.pitch;
        this.pitchIntegral = clamp(this.pitchIntegral + 9 * unit * delta, -1, 1);
        return clamp(this.pitchIntegral + 6 * unit, -1, 1);
    }

    private roll(stick: number, aircraft: AircraftState, plant: Plant, delta: number): number {
        const rolling = -aircraft.angularVelocity.z;
        const bank = this.bank(aircraft);
        const gear = aircraft.gearPosition;
        const fast = clamp(aircraft.indicatedAirspeed / 300, 0.5, 1);
        const alpha = 1 - 0.5 * clamp((aircraft.angleOfAttack - 15) / 10, 0, 1);
        const full = (ROLL_RATE.clean * fast * (1 - gear) + ROLL_RATE.gear * gear) * alpha;
        let rate = 0;
        if (Math.abs(stick) > DEAD_ZONE) {
            rate = shape(stick, 0.5) * full * DEGREES;
            this.bankReference = bank;
        } else if (Math.abs(rolling) > 20 * DEGREES) {
            this.bankReference = bank + rolling * 0.15;
        } else if (Math.abs(this.path(aircraft)) < 1) {
            const error = wrap(this.bankReference - bank);
            rate = clamp(1.5 * error, -8 * DEGREES, 8 * DEGREES);
        } else {
            // Near the vertical the bank angle means nothing: just stop rolling.
            this.bankReference = bank;
        }
        const unit = (rate - rolling) / plant.roll;
        this.rollIntegral = clamp(this.rollIntegral + 1.5 * unit * delta, -0.3, 0.3);
        const forward = (rate * plant.rollDamping) / plant.roll;
        return clamp(this.rollIntegral + forward + 3 * unit, -1, 1);
    }

    /** Rolls about the flight path, coordinates the turn and removes sideslip. */
    private yaw(aircraft: AircraftState, plant: Plant): number {
        this.right.set(1, 0, 0).applyQuaternion(aircraft.orientation);
        const alpha = clamp(aircraft.angleOfAttack * DEGREES, -0.5, 0.5);
        const rolling = -aircraft.angularVelocity.z;
        const speed = Math.max(aircraft.trueAirspeed * KNOT, 60);
        const wanted = rolling * Math.tan(alpha) - (GRAVITY / speed) * this.right.y;
        const error = wanted + aircraft.angularVelocity.y;
        const sideslip = aircraft.sideslip * DEGREES;
        return clamp((2.5 * error + 2.5 * sideslip) / plant.yaw, -1, 1);
    }
}
