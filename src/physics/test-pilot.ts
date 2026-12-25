/** Scripted pilot and flat-world helpers shared by the physics tests. */
import { Vector3 } from "three";
import type { ControlInputs, SurfaceKind, TerrainSampler, WeatherSettings } from "../core/types";
import { createDefaultControls, FlightModel } from "./flight-model";
import { createWindField } from "./wind";

export const CALM: WeatherSettings = {
    windDirection: 0,
    windSpeed: 0,
    gustSpeed: 0,
    turbulence: 0,
};
export const FRAME = 1 / 60;

export function flatTerrain(height = 0, surface: SurfaceKind = "runway"): TerrainSampler {
    return { heightAt: () => height, surfaceAt: () => surface, obstacleAt: () => false };
}

const limit = (value: number, bound = 1) => Math.max(-bound, Math.min(bound, value));

export function wrapDegrees(angle: number): number {
    return ((angle + 540) % 360) - 180;
}

export class Pilot {
    readonly model: FlightModel;
    readonly controls: ControlInputs = createDefaultControls();
    private pitchIntegral = 0;
    private throttleIntegral = 0;
    private pathIntegral = 0;

    constructor(terrain = flatTerrain(), massKg = 1157, weather = CALM) {
        this.model = new FlightModel(terrain, createWindField(weather), { massKg });
        this.controls.parkingBrake = false;
    }

    get state() {
        return this.model.state;
    }

    air(
        airspeedKnots: number,
        options: {
            altitude?: number;
            flaps?: 0 | 10 | 20 | 30;
            throttle?: number;
            engine?: boolean;
            heading?: number;
        } = {}
    ): this {
        const { altitude = 300, flaps = 0, throttle = 0.6, engine = true, heading = 90 } = options;
        this.model.resetInAir({
            position: new Vector3(0, altitude, 0),
            heading,
            airspeedKnots,
            engineRunning: engine,
            flaps,
            throttle,
        });
        this.controls.throttle = throttle;
        this.controls.flapLever = flaps;
        this.controls.elevatorTrim = this.model.trimSetting;
        if (!engine) {
            this.controls.mixture = 0;
            this.controls.ignition = "off";
        }
        return this;
    }

    ground(position = new Vector3(), heading = 90, engine = true): this {
        this.model.resetOnGround({ position, heading, engineRunning: engine });
        return this;
    }

    holdPitch(target: number): void {
        const error = target - this.state.pitch;
        this.pitchIntegral = limit(this.pitchIntegral + error * FRAME * 0.05, 0.7);
        const damping = this.state.angularVelocity.x * 0.6;
        this.controls.elevator = limit(error * 0.07 + this.pitchIntegral - damping);
    }

    /** Starts the path holds from a given pitch instead of level. */
    presetPitch(pitch: number): void {
        this.pathIntegral = pitch;
    }

    holdBank(target: number): void {
        const rollRate = -this.state.angularVelocity.z;
        this.controls.aileron = limit((target - this.state.bank) * 0.05 - rollRate * 0.3);
        this.controls.rudder = limit(this.state.lateralAcceleration * 3);
    }

    holdHeading(target: number, maximumBank = 25): void {
        this.holdBank(limit(wrapDegrees(target - this.state.heading) * 1.2, maximumBank));
    }

    /** Vertical speed in m/s through pitch. */
    holdVerticalSpeed(target: number, maximumPitch = 12): void {
        const error = target - this.state.velocity.y;
        this.pathIntegral = limit(this.pathIntegral + error * FRAME * 0.8, 10);
        this.holdPitch(Math.max(-10, Math.min(maximumPitch, this.pathIntegral + error * 2)));
    }

    holdAltitude(target: number): void {
        this.holdVerticalSpeed(limit((target - this.state.altitude) * 0.2, 4));
    }

    /** Airspeed through pitch, for climbs and glides. */
    holdSpeedWithPitch(knots: number): void {
        const error = this.state.indicatedAirspeed - knots;
        this.pathIntegral = limit(this.pathIntegral + error * FRAME * 0.15, 14);
        this.holdPitch(Math.max(-12, Math.min(16, this.pathIntegral + error * 0.5)));
    }

    holdSpeedWithThrottle(knots: number): void {
        const error = knots - this.state.indicatedAirspeed;
        this.throttleIntegral = limit(this.throttleIntegral + error * FRAME * 0.02, 0.8);
        this.controls.throttle = Math.max(
            0,
            Math.min(1, 0.3 + this.throttleIntegral + error * 0.06)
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
}
