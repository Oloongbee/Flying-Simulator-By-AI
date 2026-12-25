/** Airbus normal law: load factor and roll rate demand with protections, ground and flare modes. */
import type { AircraftSpec, AircraftState, ControlInputs } from "../core/types";
import { PitchLoop, RollLoop, pathAngle, yawDamper } from "./inner-loops";
import { approach, clamp, DEGREES, GRAVITY, type Plant } from "./plant";

const DEAD_ZONE = 0.02;
const FLARE_HEIGHT = 15.24;
const NORMAL_BANK = 33;
const MAXIMUM_BANK = 67;

export class NormalLaw {
    private readonly pitchLoop = new PitchLoop();
    private readonly rollLoop = new RollLoop();
    /** 0 on the ground (direct) … 1 in flight. */
    private airWeight = 0;
    private flareWeight = 0;
    private flarePitch = 0;
    private flaring = false;
    private trim = 0;
    private pathReference = 0;
    private bankReference = 0;
    private previousAlpha = 0;
    private alphaRate = 0;
    private fresh = true;

    constructor(private readonly spec: AircraftSpec) {}

    reset(aircraft: AircraftState): void {
        this.airWeight = aircraft.onGround ? 0 : 1;
        this.flareWeight = 0;
        this.flaring = false;
        this.pitchLoop.integral = 0;
        this.rollLoop.integral = 0;
        this.pathReference = pathAngle(aircraft);
        this.bankReference = 0;
        this.previousAlpha = aircraft.angleOfAttack;
        this.alphaRate = 0;
        this.fresh = true;
    }

    /** Follows the autopilot so that taking over is seamless. */
    follow(aircraft: AircraftState, elevator: number, trim: number): void {
        this.airWeight = aircraft.onGround ? 0 : 1;
        this.pitchLoop.integral = elevator;
        this.trim = trim;
        this.fresh = false;
        this.pathReference = pathAngle(aircraft);
        this.bankReference = clamp(aircraft.bank, -NORMAL_BANK, NORMAL_BANK);
        this.previousAlpha = aircraft.angleOfAttack;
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
        this.alphaRate += (clamp(rate, -15, 15) - this.alphaRate) * Math.min(1, delta / 0.1);
        const airborne = !aircraft.onGround;
        this.airWeight = approach(this.airWeight, airborne ? 1 : 0, delta / (airborne ? 3 : 1.5));
        const direct = this.groundElevator(pilot.elevator, aircraft);
        if (this.airWeight === 0) {
            this.follow(aircraft, direct, pilot.elevatorTrim);
            this.rollLoop.integral = 0;
            this.flaring = false;
            this.flareWeight = 0;
            output.elevator = direct;
            return;
        }
        this.updateFlare(aircraft, delta);
        let elevator = this.flaring
            ? this.flareElevator(pilot.elevator, aircraft, plant)
            : this.pitchDemand(pilot.elevator, aircraft, plant, delta);
        if (!this.flaring && this.flareWeight > 0) {
            this.pitchLoop.integral = clamp(this.pitchLoop.integral, -1, 1);
        }
        elevator = clamp(elevator, -1, 1);
        const weight = this.airWeight;
        output.elevator = direct + (elevator - direct) * weight;
        output.elevatorTrim = pilot.elevatorTrim + (this.trim - pilot.elevatorTrim) * weight;
        const aileron = this.rollDemand(pilot.aileron, aircraft, plant, delta);
        output.aileron = pilot.aileron + (aileron - pilot.aileron) * weight;
        const damper = yawDamper(aircraft, plant) * (1 - Math.abs(pilot.rudder)) * weight;
        output.rudder = clamp(pilot.rudder + damper, -1, 1);
    }

    /** Direct law with pitch rate damping and a tail strike guard. */
    private groundElevator(stick: number, aircraft: AircraftState): number {
        const pitchRate = aircraft.angularVelocity.x / DEGREES;
        let elevator = stick;
        if (stick > 0) elevator = Math.max(0, stick - 0.06 * Math.max(0, pitchRate - 2));
        const margin = this.spec.attitudes.tailStrike - 1.2 - aircraft.pitch - 0.8 * pitchRate;
        return clamp(Math.min(elevator, 0.3 * margin), -1, 1);
    }

    private updateFlare(aircraft: AircraftState, delta: number): void {
        const low = aircraft.heightAboveGround < FLARE_HEIGHT;
        if (!this.flaring && low && aircraft.velocity.y < -0.5 && this.airWeight === 1) {
            this.flaring = true;
            this.flarePitch = aircraft.pitch;
        } else if (this.flaring && aircraft.heightAboveGround > FLARE_HEIGHT + 5) {
            this.flaring = false;
            this.pathReference = pathAngle(aircraft);
        }
        this.flareWeight = approach(this.flareWeight, this.flaring ? 1 : 0, delta);
        if (this.flaring) this.flarePitch -= 0.25 * delta;
    }

    /** Memorised attitude, drifting nose down, plus the stick. */
    private flareElevator(stick: number, aircraft: AircraftState, plant: Plant): number {
        const attitude = (this.flarePitch - aircraft.pitch) * DEGREES;
        const spring = (0.8 * attitude - 1.3 * aircraft.angularVelocity.x) / plant.pitch;
        return this.pitchLoop.integral + stick * 1.1 + spring * this.flareWeight;
    }

    private pitchDemand(
        stick: number,
        aircraft: AircraftState,
        plant: Plant,
        delta: number
    ): number {
        const flaps = aircraft.flapAngle > 0.5;
        const highest = flaps ? 2 : 2.5;
        const lowest = flaps ? 0 : -1;
        const path = pathAngle(aircraft);
        const bank = aircraft.bank * DEGREES;
        const held = Math.min(Math.abs(aircraft.bank), NORMAL_BANK) * DEGREES;
        const speed = plant.speed;
        const neutral = Math.abs(stick) <= DEAD_ZONE;
        let load = Math.cos(path) / Math.cos(held);
        if (neutral && this.airWeight === 1) {
            const correction = clamp(0.4 * (this.pathReference - path), -0.02, 0.02);
            load += (speed * correction) / GRAVITY / Math.cos(held);
        } else {
            this.pathReference = path;
            const span = stick > 0 ? highest - 1 : 1 - lowest;
            load += stick * span;
        }
        load = clamp(load, lowest, highest);
        const excess = Math.max(
            aircraft.indicatedAirspeed - this.spec.speeds.neverExceed - 6,
            (aircraft.mach - (this.spec.speeds.maximumMach ?? 1) - 0.01) * 600
        );
        if (excess > 0) {
            load = Math.max(load, Math.cos(path) + Math.min(0.6, 0.2 + excess * 0.04));
            this.pathReference = path;
        }
        const pitchRate = aircraft.angularVelocity.x;
        let demand = (GRAVITY / speed) * (load - Math.cos(path) * Math.cos(bank));
        const top = aircraft.flapAngle > 30 ? 25 : 30;
        demand = Math.min(demand, 0.5 * (top - aircraft.pitch) * DEGREES);
        demand = Math.max(demand, 0.5 * (-15 - aircraft.pitch) * DEGREES);
        const limit = plant.stallAlpha(aircraft.flapAngle) - 3.2;
        const margin = limit - aircraft.angleOfAttack;
        const protectedRate = pitchRate + (0.8 * margin - this.alphaRate) * DEGREES;
        if (protectedRate < demand) {
            demand = protectedRate;
            this.pathReference = path;
        }
        const elevator = this.pitchLoop.step(demand - pitchRate, plant, delta);
        const trimming =
            aircraft.heightAboveGround > FLARE_HEIGHT &&
            Math.abs(aircraft.bank) < NORMAL_BANK &&
            Math.abs(aircraft.loadFactor - 1) < 0.25 &&
            margin > 0.5;
        if (trimming) this.trim = this.pitchLoop.offload(this.trim, plant, delta);
        return elevator;
    }

    private rollDemand(
        stick: number,
        aircraft: AircraftState,
        plant: Plant,
        delta: number
    ): number {
        const bank = aircraft.bank;
        let rate: number;
        if (Math.abs(stick) > DEAD_ZONE) {
            rate = stick * 15;
            const rolled = bank - (aircraft.angularVelocity.z / DEGREES) * 0.5;
            this.bankReference = clamp(rolled, -NORMAL_BANK, NORMAL_BANK);
        } else {
            const speed = Math.abs(bank) > NORMAL_BANK + 1 ? 5 : 8;
            rate = clamp(this.bankReference - bank, -speed, speed);
        }
        rate = clamp(rate, -MAXIMUM_BANK - bank, MAXIMUM_BANK - bank);
        return this.rollLoop.step(rate * DEGREES, aircraft, plant, delta);
    }
}
