/** Seconds until a failed engine has feathered its propeller. */
const FEATHER_TIME = 3;

/** Free turbine turboprop with a constant speed propeller and a beta / reverse range. */
import type { ControlInputs } from "../../core/types";
import { SEA_LEVEL_DENSITY } from "../atmosphere";
import type { TurbopropData } from "./data";
import { clamp, TurbineEngine, type EngineEnvironment } from "./engine";

const IDLE_POWER = 0.05;

export class TurbopropEngine extends TurbineEngine {
    private readonly disc: number;
    private failedTime = 0;

    constructor(private readonly data: TurbopropData) {
        super();
        this.disc = (Math.PI * data.propellerDiameter ** 2) / 4;
    }

    private command(throttle: number, environment: EngineEnvironment): number {
        const idle = environment.onGround ? 62 : 68;
        return Math.max(idle, 62 + 39 * clamp(throttle, 0, 1));
    }

    /** Fraction of the rated shaft power at a gas generator speed. */
    private powerAt(generator: number, density: number): number {
        const lever = clamp((generator - 62) / 39, 0, 1);
        const thermal = 1.5 * (density / SEA_LEVEL_DENSITY) ** 0.75;
        return Math.min(1, thermal) * (IDLE_POWER + (1 - IDLE_POWER) * lever ** 1.3);
    }

    /** Momentum theory with a propeller efficiency that improves with speed. */
    private propellerThrust(power: number, environment: EngineEnvironment): number {
        const speed = Math.max(0, environment.speed);
        const efficiency = 0.5 + 0.34 * Math.min(1, speed / 65);
        const useful = power * this.data.power * efficiency;
        const massFactor = 2 * environment.density * this.disc;
        let thrust = useful / (speed + 20);
        for (let iteration = 0; iteration < 6; iteration++) {
            const induced = -speed / 2 + Math.sqrt((speed * speed) / 4 + thrust / massFactor);
            thrust = Math.sqrt(thrust * (useful / Math.max(1, speed + induced)));
        }
        const blades = 0.5 * environment.density * speed * speed * this.disc * 0.035;
        return thrust - blades * (1 - power);
    }

    steadyThrust(throttle: number, environment: EngineEnvironment): number {
        const generator = this.command(throttle, environment);
        return this.propellerThrust(this.powerAt(generator, environment.density), environment);
    }

    reset(running: boolean, throttle: number, environment: EngineEnvironment): void {
        const state = this.state;
        state.running = running;
        state.failed = false;
        this.failedTime = 0;
        state.cranking = false;
        state.highSpool = running ? this.command(throttle, environment) : 0;
        state.lowSpool = 0;
        state.reverser = 0;
        state.propellerAngle = 0;
        const governed = environment.onGround && throttle < 0.2 ? 1100 : this.data.governedSpeed;
        state.revolutionsPerMinute = running ? governed : 0;
        state.thrust = running ? this.steadyThrust(throttle, environment) : 0;
        state.oilTemperature = running ? 160 : 60;
        state.exhaustGasTemperature = running ? 1100 : 60;
        this.gauges(running ? this.powerAt(state.highSpool, environment.density) : 0);
    }

    private gauges(power: number): void {
        const state = this.state;
        const { governedSpeed, fuelIdle, fuelMaximum } = this.data;
        state.powerFraction = power;
        const speed = Math.max(0.55, state.revolutionsPerMinute / governedSpeed);
        state.torque = state.running ? Math.min(110, (100 * power) / speed) : 0;
        state.lowSpool = (100 * state.revolutionsPerMinute) / governedSpeed;
        state.fuelFlow = state.running ? fuelIdle + (fuelMaximum - fuelIdle) * power : 0;
        state.oilPressure = state.running ? 100 : 0;
    }

    step(controls: ControlInputs, environment: EngineEnvironment, delta: number): void {
        const state = this.state;
        const running = this.combustion(controls, environment);
        const reversing =
            !state.failed &&
            controls.reverseThrust > 0.05 &&
            controls.throttle < 0.08 &&
            environment.onGround;
        this.failedTime = state.failed ? this.failedTime + delta : 0;
        const feathered = this.failedTime >= FEATHER_TIME;
        state.reverser = clamp(state.reverser + (reversing ? delta : -delta) / 1.5, 0, 1);

        const reverse = reversing ? clamp(controls.reverseThrust, 0, 1) * state.reverser : 0;
        const target = running
            ? Math.max(this.command(controls.throttle, environment), 62 + 32 * reverse)
            : state.cranking
              ? 26
              : 0;
        const rate = clamp((target - state.highSpool) * 1.6, -20, state.highSpool < 60 ? 5 : 19);
        state.highSpool += rate * delta;
        const power = running ? this.powerAt(state.highSpool, environment.density) : 0;

        const windmill = clamp(environment.speed / 60, 0, 1);
        const governed = feathered
            ? 0
            : running
              ? 1050 * clamp((state.highSpool - 15) / 45, 0, 1) +
                (this.data.governedSpeed - 1050) * Math.max(windmill, clamp(power * 5, 0, 1))
              : state.cranking
                ? 250
                : environment.speed * 3;
        state.revolutionsPerMinute +=
            (governed - state.revolutionsPerMinute) * Math.min(1, delta / 1.2);

        if (running) {
            const forward = this.propellerThrust(power, environment);
            const still = { ...environment, speed: 0 };
            const backward = state.reverser > 0 ? -0.4 * this.propellerThrust(power, still) : 0;
            // Ground fine pitch: an idling propeller on the ground pulls very little.
            const fine = environment.onGround
                ? 0.3 + 0.7 * clamp(controls.throttle / 0.2, 0, 1)
                : 1;
            state.thrust = forward * fine + (backward - forward * fine) * state.reverser;
        } else {
            const pressure = 0.5 * environment.density * environment.speed ** 2 * this.disc;
            // A feathered propeller turns its blades edge-on and hardly drags.
            const drag = -pressure * (feathered ? 0.004 : state.failed ? 0.05 : 0.02);
            const share = state.failed ? Math.min(1, delta / 0.8) : 1;
            state.thrust += (drag - state.thrust) * share;
        }
        const temperature = running ? 1050 + 400 * power : 60;
        state.exhaustGasTemperature +=
            (temperature - state.exhaustGasTemperature) * Math.min(1, delta / (running ? 2 : 20));
        state.oilTemperature +=
            ((running ? 180 : 60) - state.oilTemperature) * Math.min(1, delta / 120);
        state.propellerAngle =
            (state.propellerAngle + (state.revolutionsPerMinute * Math.PI * delta) / 30) %
            (Math.PI * 2);
        this.gauges(power);
    }
}
