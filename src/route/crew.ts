/** Moves flaps, gear, speed brakes, reversers and brakes on an automatic flight. */
import { minimumSpeed } from "../autoflight/autothrottle";
import type { AircraftSpec, AircraftState, AutoflightState, ControlInputs } from "../core/types";
import { stepDetent } from "../game/aircraft-profile";
import { FOOT, interceptDistance, routeSpeed, slowingDistance } from "./performance";

/** Seconds between two flap steps. */
const FLAP_PAUSE = 3;
/** Share of the distance to the glide slope intercept at which gear and flaps come out. */
const GEAR_SHARE = 0.75;
const LANDING_FLAPS_SHARE = 0.56;
const REVERSE_UNTIL = 60;

export interface Progress {
    /** Metres above the departure or destination ground. */
    height: number;
    /** Metres to the approach entry; 0 after it. */
    toEntry: number;
    /** Metres to the threshold once on the final approach, otherwise null. */
    toThreshold: number | null;
    /** Highest speed for the turn being flown, knots. */
    turnSpeed: number;
    /** True on the way to a point, where the flaps stay in. */
    holding: boolean;
}

export class Crew {
    private pause = 0;

    constructor(private readonly spec: AircraftSpec) {}

    /** Flight levers and the speed for the autothrottle. */
    fly(
        levers: ControlInputs,
        aircraft: AircraftState,
        automatic: AutoflightState,
        progress: Progress,
        delta: number
    ): void {
        const { spec } = this;
        this.pause -= delta;
        levers.parkingBrake = false;
        levers.brakeLeft = levers.brakeRight = 0;
        const { toEntry, toThreshold, height } = progress;
        const arriving = !progress.holding && toEntry < slowingDistance(spec);
        const intercept = interceptDistance(spec);
        const landing = toThreshold !== null && toThreshold < intercept * LANDING_FLAPS_SHARE;
        const configuring = toThreshold !== null && toThreshold < intercept * GEAR_SHARE;
        if (spec.retractableGear) {
            const limit = spec.speeds.maximumGearExtended ?? Infinity;
            const slow = aircraft.indicatedAirspeed < limit - 5;
            if (configuring && slow) levers.gearDown = true;
            else if (!configuring && height > 60) levers.gearDown = false;
        }
        let flaps = 0;
        if (landing && levers.gearDown) flaps = spec.flaps.landing;
        else if (configuring) flaps = spec.flaps.base;
        else if (arriving) flaps = spec.flaps.pattern;
        const climbing = !arriving && height < spec.heights.retractFlaps * FOOT;
        if (!climbing || flaps > levers.flapLever) this.moveFlaps(levers, aircraft, flaps);
        this.airBrake(levers, aircraft, automatic, configuring);
        // On the localizer the autopilot takes the speed from the flap lever.
        if (automatic.lateralMode === "localizer") {
            this.slowForFlaps(levers, automatic, flaps);
            return;
        }
        const { initialClimb, pattern } = spec.speeds;
        let speed = arriving || progress.holding ? pattern : routeSpeed(spec);
        if (climbing) speed = Math.max(initialClimb, Math.min(automatic.targetSpeed, pattern));
        else if (levers.flapLever > 0.5) speed = Math.min(speed, pattern);
        speed = Math.min(speed, progress.turnSpeed);
        // With the flaps in, the wing needs more speed than the pattern allows.
        if (levers.flapLever < 0.5) speed = Math.max(speed, spec.speeds.minimumClean);
        automatic.targetSpeed = Math.round(speed);
    }

    /** Slows down below the limit of the next flap step instead of waiting for it. */
    private slowForFlaps(levers: ControlInputs, automatic: AutoflightState, wanted: number): void {
        const { spec } = this;
        if (levers.flapLever >= wanted - 0.5) return;
        const next = stepDetent(spec, levers.flapLever, 1);
        const limit = spec.flapDetents.find((each) => each.degrees === next)?.maximumSpeed;
        const lowest = minimumSpeed(spec, levers.flapLever) + 3;
        const speed = Math.max(lowest, Math.min(limit ? limit - 12 : Infinity, spec.speeds.base));
        automatic.targetSpeed = Math.round(Math.min(automatic.targetSpeed, speed));
    }

    private moveFlaps(levers: ControlInputs, aircraft: AircraftState, wanted: number): void {
        if (this.pause > 0 || Math.abs(levers.flapLever - wanted) < 0.5) return;
        const { spec } = this;
        const speed = aircraft.indicatedAirspeed;
        const direction = wanted > levers.flapLever ? 1 : -1;
        const next = stepDetent(spec, levers.flapLever, direction);
        if (direction > 0) {
            const limit = spec.flapDetents.find((each) => each.degrees === next)?.maximumSpeed;
            if (limit && speed > limit - 4) return;
        } else if (speed < minimumSpeed(spec, next) + 4) {
            return;
        }
        levers.flapLever = next;
        this.pause = FLAP_PAUSE;
    }

    private airBrake(
        levers: ControlInputs,
        aircraft: AircraftState,
        automatic: AutoflightState,
        configuring: boolean
    ): void {
        if (!this.spec.speedBrake) return;
        if (configuring) {
            levers.speedBrake = 0;
            levers.spoilersArmed = true;
            return;
        }
        const excess = aircraft.indicatedAirspeed - automatic.targetSpeed;
        if (excess > 12 && levers.throttle < 0.08 && levers.flapLever < 0.5) {
            levers.speedBrake = 0.5;
        } else if (excess < 4) {
            levers.speedBrake = 0;
        }
    }

    /** Cleans up while the autopilot climbs away from a missed approach. */
    goAround(levers: ControlInputs, aircraft: AircraftState, delta: number): void {
        const { spec } = this;
        this.pause -= delta;
        levers.speedBrake = 0;
        levers.spoilersArmed = false;
        const climbing = aircraft.velocity.y > 1.5;
        if (spec.retractableGear && climbing) levers.gearDown = false;
        const high = aircraft.heightAboveGround > spec.heights.retractFlaps * FOOT * 0.6;
        this.moveFlaps(levers, aircraft, climbing && high ? 0 : spec.flaps.takeoff);
    }

    /** Stops on the runway. Returns true once the aircraft stands still. */
    rollOut(levers: ControlInputs, aircraft: AircraftState, runwayLeft: number): boolean {
        levers.throttle = 0;
        const reverse = this.spec.reverseThrust && aircraft.groundSpeed > REVERSE_UNTIL;
        if (this.spec.reverseThrust) levers.reverseThrust = reverse ? 1 : 0;
        const speed = aircraft.groundSpeed * 0.5144;
        // Enough to stop 400 m before the end, never less than a normal brake application.
        const needed = (speed * speed) / (2 * Math.max(50, runwayLeft - 400));
        const nose = aircraft.time - this.touchdown > 1.5;
        const brake = nose ? Math.min(1, Math.max(0.5, needed / 2)) : 0;
        levers.brakeLeft = levers.brakeRight = brake;
        if (aircraft.groundSpeed > 1) return false;
        levers.parkingBrake = true;
        levers.reverseThrust = 0;
        levers.speedBrake = 0;
        levers.spoilersArmed = false;
        levers.brakeLeft = levers.brakeRight = 0;
        return true;
    }

    /** Simulation time of the touchdown, seconds. */
    touchdown = 0;
}
