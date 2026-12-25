/** Scripted pilot and standard manoeuvres for the transport tests. */
import { Vector3 } from "three";
import { AIRCRAFT_SPECS } from "../core/aircraft-specs";
import type { ControlInputs, TouchdownEvent } from "../core/types";
import { KNOT } from "./c172-data";
import { createDefaultControls, FlightModel } from "./flight-model";
import { CALM, flatTerrain, FRAME, wrapDegrees } from "./test-pilot";
import type { TransportData } from "./transport/data";
import { createWindField } from "./wind";

const limit = (value: number, bound = 1) => Math.max(-bound, Math.min(bound, value));

export class TransportPilot {
    readonly model: FlightModel;
    readonly controls: ControlInputs = createDefaultControls();
    readonly spec;
    readonly touchdowns: TouchdownEvent[] = [];
    private pitchIntegral = 0;
    private pathIntegral = 0;
    private throttleIntegral = 0;

    constructor(
        readonly id: TransportData["id"],
        readonly mass = AIRCRAFT_SPECS[id].typicalMass,
        weather = CALM
    ) {
        this.spec = AIRCRAFT_SPECS[id];
        this.model = new FlightModel(flatTerrain(), createWindField(weather), {
            aircraft: id,
            massKg: mass,
        });
        this.model.onTouchdown = (event) => this.touchdowns.push(event);
        this.controls.parkingBrake = false;
    }

    get state() {
        return this.model.state;
    }

    /** Reference speed of the typical mass scaled to the actual mass. */
    scaled(knots: number): number {
        return knots * Math.sqrt(this.mass / this.spec.typicalMass);
    }

    air(airspeedKnots: number, { altitude = 600, flaps = 0, gear = false, path = 0 } = {}): this {
        const throttle = this.model.levelThrottle(airspeedKnots, altitude, flaps, gear, path);
        this.model.resetInAir({
            position: new Vector3(0, altitude, 0),
            heading: 90,
            airspeedKnots,
            engineRunning: true,
            flaps,
            throttle,
            gearDown: gear,
        });
        this.controls.throttle = throttle;
        this.controls.flapLever = flaps;
        this.controls.gearDown = gear;
        this.controls.elevatorTrim = this.model.trimSetting;
        this.pathIntegral = this.state.pitch;
        return this;
    }

    ground(engine = true): this {
        this.model.resetOnGround({ position: new Vector3(), heading: 90, engineRunning: engine });
        return this;
    }

    holdPitch(target: number): void {
        const error = target - this.state.pitch;
        this.pitchIntegral = limit(this.pitchIntegral + error * FRAME * 0.06, 0.8);
        const damping = this.state.angularVelocity.x * 2;
        this.controls.elevator = limit(error * 0.12 + this.pitchIntegral - damping);
    }

    holdHeading(target = 90): void {
        const bank = limit(wrapDegrees(target - this.state.heading) * 1.5, 20);
        const rollRate = -this.state.angularVelocity.z;
        this.controls.aileron = limit((bank - this.state.bank) * 0.05 - rollRate * 1.2);
        this.controls.rudder = limit(this.state.lateralAcceleration * 2);
    }

    /** Vertical speed in m/s through pitch. */
    holdVerticalSpeed(target: number): void {
        const error = target - this.state.velocity.y;
        this.pathIntegral = limit(this.pathIntegral + error * FRAME * 0.35, 18);
        this.holdPitch(limit(this.pathIntegral + error * 0.8, 20));
    }

    holdSpeedWithPitch(knots: number): void {
        const error = this.state.indicatedAirspeed - knots;
        this.pathIntegral = limit(this.pathIntegral + error * FRAME * 0.08, 25);
        this.holdPitch(limit(this.pathIntegral + error * 0.35, 25));
    }

    holdSpeedWithThrottle(knots: number, base: number): void {
        const error = knots - this.state.indicatedAirspeed;
        this.throttleIntegral = limit(this.throttleIntegral + error * FRAME * 0.01, 0.4);
        this.controls.throttle = Math.max(
            0,
            Math.min(1, base + this.throttleIntegral + error * 0.04)
        );
    }

    step(): void {
        this.model.step(this.controls, FRAME);
    }

    run(seconds: number, fly: (time: number) => void = () => {}): this {
        const frames = Math.round(seconds / FRAME);
        for (let frame = 0; frame < frames; frame++) {
            fly(frame * FRAME);
            this.step();
        }
        return this;
    }

    /** Slows down level at idle and returns the speeds of the warning and of the stall. */
    stall(flaps: number, gear: boolean): { warning: number; stall: number } {
        this.air(this.scaled(flaps > 0 ? 170 : 215) * (this.id === "kingair350" ? 0.75 : 1), {
            altitude: 1500,
            flaps,
            gear,
        });
        const cruise = this.controls.throttle;
        let warning = 0;
        let lowest = 999;
        for (let time = 0; time < 200 && !this.state.stalled; time += FRAME) {
            // About one knot per second.
            const target = this.state.calibratedAirspeed;
            this.controls.throttle = Math.max(0, cruise * (1 - time / 25));
            this.holdVerticalSpeed(0);
            this.holdHeading();
            this.step();
            lowest = Math.min(lowest, target);
            if (!warning && this.state.stallWarning > 0.5) warning = this.state.calibratedAirspeed;
        }
        return { warning, stall: lowest };
    }

    takeoff(height: number): { distance: number; liftoff: number; pitch: number; speed: number } {
        const { spec, controls, state } = this;
        controls.flapLever = spec.flaps.takeoff;
        this.ground();
        this.run(20);
        const start = state.position.clone();
        controls.throttle = 1;
        let liftoff = 0;
        let pitch = 0;
        let speed = 0;
        let target = state.pitch;
        for (let time = 0; time < 90 && state.heightAboveGround < height; time += FRAME) {
            if (state.indicatedAirspeed < this.scaled(spec.speeds.rotate)) {
                controls.elevator = 0;
                this.holdHeading();
                controls.aileron = 0;
            } else {
                target = Math.min(spec.attitudes.rotation, target + 2.2 * FRAME);
                this.holdPitch(target);
            }
            this.step();
            if (!liftoff && !state.onGround) {
                liftoff = state.position.distanceTo(start);
                pitch = state.pitch;
                speed = state.indicatedAirspeed;
            }
        }
        return {
            distance: Math.hypot(state.position.x - start.x, state.position.z),
            liftoff: speed,
            pitch,
            speed,
        };
    }

    /** From 50 ft on a 3° path to a standstill. */
    landing(): { distance: number; sink: number; pitch: number; speed: number } {
        const { spec, controls, state } = this;
        const reference = this.scaled(spec.speeds.final);
        const flaps = spec.flaps.landing;
        this.air(reference, { altitude: 45, flaps, gear: true, path: -3 });
        controls.spoilersArmed = true;
        const approach = controls.throttle;
        const gearHeight = state.heightAboveGround;
        // Put the wheels 50 ft above the ground.
        state.position.y += 15.24 - gearHeight;
        const start = state.position.x;
        let target = state.pitch;
        const flare = Math.min(30, spec.heights.flare) * 0.3048;
        const sinkRate = reference * KNOT * Math.sin((3 * Math.PI) / 180);
        for (let time = 0; time < 120; time += FRAME) {
            if (this.touchdowns.length === 0) {
                const height = state.heightAboveGround;
                if (height > flare) {
                    this.holdSpeedWithThrottle(reference, approach);
                    this.holdVerticalSpeed(-sinkRate);
                    target = state.pitch;
                } else {
                    controls.throttle = Math.max(0, controls.throttle - FRAME * 0.15);
                    const wanted = -0.8 - (height / flare) * (sinkRate - 0.8);
                    target = Math.min(
                        spec.attitudes.flare + 1,
                        target + limit(wanted - state.velocity.y, 3) * FRAME * 3
                    );
                    this.holdPitch(target);
                }
            } else if (!state.wheels[0].onGround) {
                controls.throttle = 0;
                target -= 2 * FRAME;
                this.holdPitch(target);
                if (state.time - this.touchdowns[0].time > 1.5) {
                    controls.brakeLeft = controls.brakeRight = 0.5;
                }
            } else if (state.time - this.touchdowns[0].time > 1.5) {
                controls.throttle = 0;
                controls.reverseThrust = state.groundSpeed > 60 ? 1 : 0;
                controls.brakeLeft = controls.brakeRight = 1;
                controls.elevator = 0;
                controls.rudder = limit(wrapDegrees(90 - state.heading) * 0.2);
            }
            this.step();
            if (this.touchdowns.length > 0 && state.groundSpeed < 1) break;
        }
        const event = this.touchdowns[0];
        return {
            distance: state.position.x - start,
            sink: event?.sinkRateFeetPerMinute ?? -1,
            pitch: event?.pitch ?? -1,
            speed: event?.indicatedAirspeed ?? -1,
        };
    }
}
