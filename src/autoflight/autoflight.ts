/** Autopilot, autothrottle and flight director. */
import { createAutoflightState } from "../core/defaults";
import type {
    AircraftSpec,
    AircraftState,
    AutoflightCommand,
    AutoflightState,
    ControlInputs,
    NavigationState,
} from "../core/types";
import { Autothrottle, maximumSpeed, minimumSpeed } from "./autothrottle";
import { Guidance } from "./guidance";
import {
    controlLink,
    PitchLoop,
    RollLoop,
    pathAngle,
    pitchRateFor,
    yawDamper,
} from "./inner-loops";
import { approach, clamp, DEGREES, GRAVITY, KNOT, Plant } from "./plant";

/** Seconds during which a selected target counts as "just chosen". */
const RECENT = 30;
/** 100 ft in metres. */
const MINIMUM_HEIGHT = 30.48;

export class Autoflight {
    readonly state: AutoflightState;
    private readonly plant: Plant;
    private readonly guidance: Guidance;
    private readonly autothrottle: Autothrottle;
    private readonly pitchLoop = new PitchLoop();
    private readonly rollLoop = new RollLoop();
    /** Times of the last target changes. */
    private readonly chosen = { heading: -RECENT, altitude: -RECENT, speed: -RECENT };
    private engaging = false;
    private engagingThrottle = false;
    private elevator = 0;
    private aileron = 0;
    private rudder = 0;
    private trim = 0;
    private rudderIntegral = 0;
    private approachFlaps: number | null = null;

    constructor(private readonly spec: AircraftSpec) {
        this.state = createAutoflightState(spec);
        this.plant = new Plant(spec);
        this.guidance = new Guidance(spec);
        this.autothrottle = new Autothrottle(spec);
    }

    /** Call after every flight model reset. `course` is the landing direction in degrees. */
    reset(aircraft: AircraftState, course: number): void {
        Object.assign(this.state, createAutoflightState(this.spec));
        this.state.targetHeading = Math.round(aircraft.onGround ? course : aircraft.heading);
        this.guidance.course = course;
        this.guidance.resetApproach();
        this.chosen.heading = this.chosen.altitude = this.chosen.speed = -RECENT;
        this.engaging = this.engagingThrottle = false;
        this.approachFlaps = null;
    }

    command(command: AutoflightCommand, aircraft: AircraftState): void {
        const state = this.state;
        if (!state.available) return;
        switch (command.kind) {
            case "toggleAutopilot":
                this.toggleAutopilot(aircraft);
                break;
            case "toggleAutothrottle":
                this.toggleAutothrottle(aircraft);
                break;
            case "armApproach":
                if (state.approachArmed) {
                    state.approachArmed = false;
                    this.guidance.resetApproach();
                } else if (!aircraft.onGround) {
                    state.approachArmed = true;
                    this.approachFlaps = null;
                }
                break;
            case "changeHeading":
                state.targetHeading = (((state.targetHeading + command.delta) % 360) + 360) % 360;
                this.chosen.heading = aircraft.time;
                break;
            case "changeAltitude": {
                const feet = Math.round((state.targetAltitude + command.delta) / 100) * 100;
                state.targetAltitude = clamp(feet, 0, 40000);
                this.chosen.altitude = aircraft.time;
                if (state.verticalMode === "verticalSpeed") state.verticalMode = "altitude";
                break;
            }
            case "changeVerticalSpeed":
                state.targetVerticalSpeed = clamp(
                    state.targetVerticalSpeed + command.delta,
                    -6000,
                    6000
                );
                if (state.autopilot) state.verticalMode = "verticalSpeed";
                break;
            case "changeSpeed": {
                const lowest = Math.round(minimumSpeed(this.spec, this.spec.flaps.landing));
                state.targetSpeed = clamp(
                    state.targetSpeed + command.delta,
                    lowest,
                    this.spec.speeds.neverExceed - 10
                );
                this.chosen.speed = aircraft.time;
                break;
            }
        }
    }

    private toggleAutopilot(aircraft: AircraftState): void {
        const state = this.state;
        if (state.autopilot) {
            state.autopilot = false;
            return;
        }
        if (aircraft.onGround || aircraft.heightAboveGround < MINIMUM_HEIGHT) return;
        state.autopilot = true;
        this.engaging = true;
        if (aircraft.time - this.chosen.heading >= RECENT) {
            state.targetHeading = Math.round(aircraft.heading) % 360;
        }
        const feet = aircraft.altitude / 0.3048;
        const climbing = (state.targetAltitude - feet) * aircraft.verticalSpeed > 0;
        const underWay = climbing && Math.abs(aircraft.verticalSpeed) > 300;
        if (aircraft.time - this.chosen.altitude >= RECENT && !underWay) {
            state.targetAltitude = clamp(Math.round(feet / 100) * 100, 0, 40000);
        }
        state.verticalMode = "altitude";
    }

    private toggleAutothrottle(aircraft: AircraftState): void {
        const state = this.state;
        if (state.autothrottle) {
            state.autothrottle = false;
            return;
        }
        if (aircraft.onGround) return;
        state.autothrottle = true;
        this.engagingThrottle = true;
        if (aircraft.time - this.chosen.speed >= RECENT) {
            state.targetSpeed = Math.round(aircraft.indicatedAirspeed);
        }
    }

    /** Overwrites the controls it flies; call once per frame after the pilot input. */
    apply(
        controls: ControlInputs,
        aircraft: AircraftState,
        navigation: NavigationState,
        delta: number
    ): void {
        const state = this.state;
        if (!state.available) return;
        const link = controlLink(controls);
        const step = Math.min(delta, 0.1);
        if (aircraft.onGround) {
            state.autothrottle = false;
            if (!this.guidance.flaring) state.autopilot = false;
            if (aircraft.groundSpeed < 30) {
                state.autopilot = false;
                state.approachArmed = false;
                this.guidance.resetApproach();
            }
        }
        const plant = this.plant.update(aircraft);
        if (this.engaging) this.takeOver(controls, aircraft);
        this.guidance.update(state, aircraft, navigation, step);
        this.guidance.publish(state, aircraft);
        this.director(aircraft);
        if (this.guidance.established && !aircraft.onGround) {
            this.approachSpeed(controls, aircraft);
        }
        if (state.autothrottle) {
            if (this.engagingThrottle) this.autothrottle.engage(controls, aircraft);
            this.engagingThrottle = false;
            const retard = this.guidance.flaring && aircraft.heightAboveGround < 9;
            this.autothrottle.apply(controls, aircraft, state.targetSpeed, retard, step);
        }
        link.autopilot = state.autopilot;
        if (state.autopilot) this.fly(controls, aircraft, plant, step);
    }

    private takeOver(controls: ControlInputs, aircraft: AircraftState): void {
        const link = controlLink(controls);
        this.engaging = false;
        this.elevator = this.pitchLoop.integral = link.elevator;
        this.trim = link.trim;
        this.aileron = controls.aileron;
        this.rudder = controls.rudder;
        this.rollLoop.integral = 0;
        this.rudderIntegral = 0;
        this.guidance.engage(aircraft);
    }

    private director(aircraft: AircraftState): void {
        const { demand } = this.guidance;
        const climb = this.spec.attitudes.climb;
        const pitch = aircraft.angleOfAttack + demand.path / DEGREES;
        this.state.directorBank = aircraft.onGround ? 0 : demand.bank;
        this.state.directorPitch = aircraft.onGround ? climb : clamp(pitch, -10, 20);
    }

    /** Follows the flap lever down to the final approach speed. */
    private approachSpeed(controls: ControlInputs, aircraft: AircraftState): void {
        const flaps = controls.flapLever;
        if (flaps === this.approachFlaps) return;
        const extending = flaps > (this.approachFlaps ?? 0);
        this.approachFlaps = flaps;
        const { pattern, base, final, minimumClean } = this.spec.speeds;
        const { landing, base: baseFlaps } = this.spec.flaps;
        let speed = Math.max(pattern, minimumClean * 0.95);
        if (flaps >= landing) {
            const headwind = aircraft.trueAirspeed - aircraft.groundSpeed;
            speed = final + clamp(headwind / 3, 0, 5);
        } else if (flaps >= baseFlaps) {
            speed = base;
        } else if (flaps > 0) {
            speed = pattern;
        }
        // Never speeds up again after the pilot has already selected a lower speed.
        if (extending && flaps < landing) speed = Math.min(speed, this.state.targetSpeed);
        this.state.targetSpeed = Math.round(Math.min(speed, maximumSpeed(this.spec, controls)));
    }

    private fly(
        controls: ControlInputs,
        aircraft: AircraftState,
        plant: Plant,
        delta: number
    ): void {
        const { demand } = this.guidance;
        const ground = aircraft.onGround;
        let path = demand.path;
        const shortfall =
            minimumSpeed(this.spec, controls.flapLever) - 3 - aircraft.indicatedAirspeed;
        if (shortfall > 0 && !this.guidance.flaring) {
            path = Math.min(path, pathAngle(aircraft) - 0.004 * shortfall);
        }
        const speed = plant.speed;
        const limit = ((this.guidance.flaring ? 0.15 : 0.08) * GRAVITY) / speed;
        const pathRate = clamp(demand.gain * (path - pathAngle(aircraft)), -limit, limit);
        let elevator: number;
        if (ground) {
            elevator = approach(this.elevator, -0.1, 0.25 * delta);
        } else {
            const rate = pitchRateFor(pathRate, aircraft, speed);
            elevator = this.pitchLoop.step(rate - aircraft.angularVelocity.x, plant, delta);
            if (aircraft.heightAboveGround > 30) {
                this.trim = this.pitchLoop.offload(this.trim, plant, delta);
            }
        }
        const rollRate = clamp(0.8 * (demand.bank - aircraft.bank), -7, 7) * DEGREES;
        const aileron = ground
            ? clamp(-0.05 * aircraft.bank, -0.5, 0.5)
            : this.rollLoop.step(rollRate, aircraft, plant, delta);
        const rudder = this.rudderDemand(aircraft, plant, delta);
        this.elevator = approach(this.elevator, elevator, 2 * delta);
        this.aileron = approach(this.aileron, aileron, 2 * delta);
        this.rudder = approach(this.rudder, rudder, 2 * delta);
        controls.elevator = this.elevator;
        controls.aileron = this.aileron;
        controls.rudder = this.rudder;
        controls.elevatorTrim = this.trim;
    }

    private rudderDemand(aircraft: AircraftState, plant: Plant, delta: number): number {
        const heading = this.guidance.demand.rudderHeading;
        if (heading === null) {
            this.rudderIntegral = 0;
            return yawDamper(aircraft, plant);
        }
        const error = ((((heading - aircraft.heading + 180) % 360) + 360) % 360) - 180;
        const yawRate = -aircraft.angularVelocity.y;
        const slow = aircraft.groundSpeed * KNOT < 45;
        this.rudderIntegral = clamp(this.rudderIntegral + 0.04 * error * delta, -0.35, 0.35);
        const steer = (0.9 * error * DEGREES - 1.3 * yawRate) / plant.yaw;
        return clamp((slow ? steer * 0.5 : steer) + this.rudderIntegral, -1, 1);
    }
}
