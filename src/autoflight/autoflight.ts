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
    private yawTrim = 0;
    private around = false;
    /** Full thrust until the go-around has stopped the descent. */
    private fullThrust = false;

    constructor(private readonly spec: AircraftSpec) {
        this.state = createAutoflightState(spec);
        this.plant = new Plant(spec);
        this.guidance = new Guidance(spec);
        this.autothrottle = new Autothrottle(spec);
    }

    /** True from the go-around command until the climb is over. */
    get goingAround(): boolean {
        return this.around;
    }

    /** True from the flare to the end of the automatic roll-out. */
    get landing(): boolean {
        return this.guidance.flaring;
    }

    /** Another runway: `course` is its landing direction in degrees. */
    setCourse(course: number): void {
        this.guidance.course = course;
        this.leaveApproach();
    }

    /** Back to the selected heading and altitude. */
    leaveApproach(): void {
        const { state } = this;
        this.guidance.resetApproach();
        state.approachArmed = false;
        state.lateralMode = state.autopilot ? "heading" : "off";
        this.approachFlaps = null;
    }

    /** Selects the present heading and altitude. */
    holdPresent(aircraft: AircraftState): void {
        const { state } = this;
        this.leaveApproach();
        state.targetHeading = Math.round(aircraft.heading) % 360;
        state.targetAltitude = Math.round(aircraft.altitude / 30.48) * 100;
        state.verticalMode = "altitude";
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
        this.around = this.fullThrust = false;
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
            case "goAround":
                this.goAround(command.altitude, aircraft);
                break;
            case "armApproach":
                this.around = false;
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

    /** Leaves the approach and climbs straight ahead to `altitude` feet. */
    private goAround(altitude: number, aircraft: AircraftState): void {
        const state = this.state;
        if (aircraft.onGround) return;
        state.approachArmed = false;
        this.guidance.resetApproach();
        this.approachFlaps = null;
        this.around = this.fullThrust = true;
        state.targetHeading = ((Math.round(this.guidance.course) % 360) + 360) % 360;
        state.targetAltitude = Math.round(altitude / 100) * 100;
        state.verticalMode = "altitude";
        state.autothrottle = true;
        this.engagingThrottle = false;
        state.targetSpeed = this.spec.speeds.initialClimb;
        this.chosen.heading = this.chosen.altitude = this.chosen.speed = aircraft.time;
    }

    /** Raises the speed once the flaps are in and ends the mode at the selected altitude. */
    private followGoAround(controls: ControlInputs, aircraft: AircraftState): void {
        const state = this.state;
        const { pattern } = this.spec.speeds;
        if (controls.flapLever <= 0.5 && state.targetSpeed < pattern) state.targetSpeed = pattern;
        const error = state.targetAltitude * 0.3048 - aircraft.altitude;
        if (Math.abs(error) < MINIMUM_HEIGHT) this.around = this.fullThrust = false;
        if (aircraft.velocity.y > 5 || error < 60) this.fullThrust = false;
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
        if (this.around) this.followGoAround(controls, aircraft);
        this.guidance.update(state, aircraft, navigation, step);
        // Pull up briskly while still sinking.
        if (this.fullThrust) this.guidance.demand.gain = 1.4;
        this.guidance.publish(state, aircraft);
        this.director(aircraft);
        if (this.guidance.established && !aircraft.onGround) {
            this.approachSpeed(controls, aircraft);
        }
        if (state.autothrottle && this.fullThrust) {
            controls.throttle = approach(controls.throttle, 1, 0.8 * step);
            this.autothrottle.engage(controls, aircraft);
        } else if (state.autothrottle) {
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
        this.yawTrim = controls.rudderTrim;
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
        // Without a flap lever the gear decides the approach speed.
        if (this.spec.flyByWire === "fighter") {
            const { base, final } = this.spec.speeds;
            const speed = controls.gearDown ? final : Math.min(base, this.state.targetSpeed);
            this.state.targetSpeed = Math.round(speed);
            return;
        }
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

    /** The demanded path, lowered when the speed runs short. */
    private protectedPath(controls: ControlInputs, aircraft: AircraftState): number {
        const { path } = this.guidance.demand;
        const margin = this.around ? 0 : 3;
        const shortfall =
            minimumSpeed(this.spec, controls.flapLever, controls.gearDown) -
            margin -
            aircraft.indicatedAirspeed;
        if (shortfall <= 0 || this.guidance.flaring) return path;
        const lower = pathAngle(aircraft) - 0.004 * shortfall;
        // Close to the ground on one engine a go-around keeps climbing gently and gains speed.
        return Math.min(path, this.around ? Math.max(lower, 0.015) : lower);
    }

    private fly(
        controls: ControlInputs,
        aircraft: AircraftState,
        plant: Plant,
        delta: number
    ): void {
        const { demand } = this.guidance;
        const ground = aircraft.onGround;
        const path = this.protectedPath(controls, aircraft);
        const speed = plant.speed;
        const brisk = this.guidance.flaring || this.fullThrust;
        const steady = this.spec.flyByWire === "fighter" ? 0.25 : 0.08;
        const limit = ((brisk ? Math.max(0.15, steady) : steady) * GRAVITY) / speed;
        const pathRate = clamp(demand.gain * (path - pathAngle(aircraft)), -limit, limit);
        let elevator: number;
        if (ground) {
            elevator = approach(this.elevator, -0.1, 0.25 * delta);
        } else {
            const rate = pitchRateFor(pathRate, aircraft, speed);
            // The fighter's elevator is so strong that the loop needs a higher gain.
            const gain = this.spec.flyByWire === "fighter" ? 2.5 : 1;
            const error = gain * (rate - aircraft.angularVelocity.x);
            elevator = this.pitchLoop.step(error, plant, delta);
            if (aircraft.heightAboveGround > 30) {
                this.trim = this.pitchLoop.offload(this.trim, plant, delta);
            }
        }
        // A fighter may be engaged at any attitude: it rolls level briskly before pulling.
        const fighter = this.spec.flyByWire === "fighter";
        const fastest = fighter && Math.abs(demand.bank - aircraft.bank) > 30 ? 40 : 7;
        const rollRate = clamp(0.8 * (demand.bank - aircraft.bank), -fastest, fastest) * DEGREES;
        if (fighter && !ground && Math.abs(aircraft.bank) > 75) {
            elevator = this.pitchLoop.step(-aircraft.angularVelocity.x, plant, delta);
        }
        const aileron = ground
            ? clamp(-0.05 * aircraft.bank, -0.5, 0.5)
            : this.rollLoop.step(rollRate, aircraft, plant, delta);
        const rudder = this.rudderDemand(aircraft, plant, delta);
        this.trimYaw(aircraft, plant, delta);
        this.elevator = approach(this.elevator, elevator, 2 * delta);
        this.aileron = approach(this.aileron, aileron, 2 * delta);
        this.rudder = approach(this.rudder, rudder, 2 * delta);
        controls.elevator = this.elevator;
        controls.aileron = this.aileron;
        // With the heading held on the rudder, the demand is the total deflection.
        const steering = this.guidance.demand.rudderHeading !== null;
        controls.rudder = steering ? clamp(this.rudder - this.yawTrim, -1, 1) : this.rudder;
        controls.rudderTrim = this.yawTrim;
        controls.elevatorTrim = this.trim;
    }

    /** Carries the asymmetric thrust in the rudder trim, where it stays on disconnection. */
    private trimYaw(aircraft: AircraftState, plant: Plant, delta: number): void {
        if (aircraft.onGround) {
            this.yawTrim = approach(this.yawTrim, 0, 0.15 * delta);
        } else if (aircraft.engines.some((engine) => engine.failed)) {
            this.yawTrim = plant.followAsymmetry(this.yawTrim, aircraft, 1.5, delta);
        }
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
