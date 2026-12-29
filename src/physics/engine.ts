/** Lycoming IO-360-L2A with a fixed-pitch propeller. */
import { createEngineState } from "../core/defaults";
import type { ControlInputs, EngineState } from "../core/types";
import { PROPELLER } from "./c172-data";
import { SEA_LEVEL_DENSITY } from "./atmosphere";

const ADVANCE = [0, 0.2, 0.4, 0.6, 0.75, 0.9, 1.05, 1.1, 1.3, 1.6, 2.0];
const THRUST = [0.1, 0.096, 0.082, 0.062, 0.0465, 0.028, 0.006, -0.002, -0.03, -0.12, -0.2];
const POWER = [0.06, 0.061, 0.0585, 0.0525, 0.0448, 0.032, 0.012, 0.004, -0.025, -0.075, -0.13];
const RATED_POWER = 134200;

function lookup(table: number[], advance: number): number {
    const value = Math.min(2, Math.max(0, advance));
    let index = 1;
    while (index < ADVANCE.length - 1 && ADVANCE[index] < value) index++;
    const blend = (value - ADVANCE[index - 1]) / (ADVANCE[index] - ADVANCE[index - 1]);
    return table[index - 1] + (table[index] - table[index - 1]) * blend;
}

function fullThrottleTorque(rpm: number): number {
    // Flat curve: slightly more torque below rated speed, falling off at very low speed.
    const offset = (rpm - 2400) / 1000;
    return 478 - 28 * Math.max(0, offset) * offset - 25 * Math.min(0, offset) ** 2;
}

function frictionTorque(rpm: number): number {
    return 20 + 29 * (rpm / 1000);
}

function mixtureFactor(strength: number): number {
    if (strength < 0.45) return 0;
    if (strength < 0.9) return 1 - ((0.9 - strength) / 0.45) ** 2;
    if (strength > 1.05) return Math.max(0.6, 1 - 0.8 * (strength - 1.05));
    return 1;
}

export class Engine {
    readonly state: EngineState = createEngineState();
    /** Aerodynamic torque absorbed by the propeller, N·m. */
    propellerTorque = 0;
    /** Torque the engine delivers to the shaft, N·m; reacts on the airframe. */
    shaftTorque = 0;
    private crankingTime = 0;
    private runningTime = 10;

    reset(running: boolean, rpm: number): void {
        const state = this.state;
        state.running = running;
        state.failed = false;
        state.cranking = false;
        state.revolutionsPerMinute = rpm;
        state.thrust = 0;
        state.propellerAngle = 0;
        state.oilTemperature = running ? 170 : 60;
        state.exhaustGasTemperature = running ? 1100 : 60;
        this.propellerTorque = 0;
        this.shaftTorque = 0;
        this.crankingTime = 0;
        this.runningTime = 10;
    }

    step(
        controls: ControlInputs,
        axialSpeed: number,
        density: number,
        busVoltage: number,
        hasFuel: boolean,
        delta: number
    ): void {
        const state = this.state;
        const rpm = state.revolutionsPerMinute;
        const sigma = density / SEA_LEVEL_DENSITY;
        const sparking = controls.ignition !== "off";
        const strength = controls.mixture / sigma;
        const combustible = !state.failed && sparking && hasFuel && controls.mixture > 0.05;

        state.cranking = !state.failed && controls.ignition === "start" && busVoltage > 18;
        this.crankingTime = state.cranking ? this.crankingTime + delta : 0;
        if (!state.running && combustible && mixtureFactor(strength) > 0.3) {
            if ((this.crankingTime > 0.9 && rpm > 120) || rpm > 450) {
                state.running = true;
                this.runningTime = 0;
            }
        }
        if (state.running && (!combustible || mixtureFactor(strength) <= 0 || rpm < 150)) {
            state.running = false;
        }

        // Intake: choked by the throttle plate, so manifold pressure falls as rpm rises.
        const opening = 0.0136 + 0.9864 * controls.throttle ** 1.7;
        const flow = (opening * 5) / Math.max(rpm / 2700, 0.08);
        const manifold = flow / Math.sqrt(1 + flow * flow);

        let indicated = 0;
        if (state.running) {
            this.runningTime += delta;
            const load = Math.max(0, (manifold - 0.15) / 0.83);
            const densityFactor = Math.max(0, 1.132 * sigma - 0.132);
            const magnetos =
                controls.ignition === "left" || controls.ignition === "right" ? 0.955 : 1;
            const rough =
                this.runningTime < 3
                    ? 1 + 0.25 * (1 - this.runningTime / 3) * Math.sin(this.runningTime * 23)
                    : 1;
            indicated =
                Math.min(1, load) *
                (fullThrottleTorque(rpm) * densityFactor + frictionTorque(rpm)) *
                mixtureFactor(strength) *
                magnetos *
                rough;
        }
        const starter = state.cranking ? Math.max(0, 120 * (1 - rpm / 270)) : 0;

        const revolutions = rpm / 60;
        const advance = axialSpeed / (Math.max(revolutions, 0.5) * PROPELLER.diameter);
        const base = density * revolutions * revolutions * PROPELLER.diameter ** 4;
        state.thrust = lookup(THRUST, advance) * base;
        this.propellerTorque = (lookup(POWER, advance) * base * PROPELLER.diameter) / (2 * Math.PI);

        const friction = frictionTorque(rpm) * Math.min(1, rpm / 60);
        this.shaftTorque = indicated + starter - friction;
        const omega = revolutions * 2 * Math.PI;
        const next = Math.max(
            0,
            omega + ((this.shaftTorque - this.propellerTorque) / PROPELLER.inertia) * delta
        );
        state.revolutionsPerMinute = (next * 60) / (2 * Math.PI);
        state.propellerAngle = (state.propellerAngle + next * delta) % (Math.PI * 2);

        const power = state.running ? Math.max(0, this.shaftTorque * next) : 0;
        state.powerFraction = Math.min(1, power / RATED_POWER);
        state.fuelFlow = state.running
            ? 16.5 * manifold * (rpm / 2700) * controls.mixture + 0.6 * controls.mixture
            : 0;
        const peakNearness = 1 - Math.min(1, Math.abs(strength - 0.75) * 1.6);
        const exhaustTarget = state.running
            ? 850 + 350 * state.powerFraction + 350 * peakNearness
            : 60;
        state.exhaustGasTemperature += (exhaustTarget - state.exhaustGasTemperature) * (delta / 4);
        const oilTarget = state.running ? 150 + 70 * state.powerFraction : 60;
        state.oilTemperature += (oilTarget - state.oilTemperature) * (delta / 90);
        const pressureTarget = Math.min(
            85,
            state.revolutionsPerMinute * 0.045 + (state.running ? 15 : 0)
        );
        state.oilPressure += (pressureTarget - state.oilPressure) * Math.min(1, delta / 0.8);
    }
}
