/** Common interface of the turbine engines and their electrical start sequence. */
import { createEngineState } from "../../core/defaults";
import type { ControlInputs, EngineState } from "../../core/types";

export interface EngineEnvironment {
    /** Forward airspeed, m/s. */
    speed: number;
    mach: number;
    density: number;
    onGround: boolean;
    /** Flaps or gear out in flight: the idle is higher. */
    approachIdle: boolean;
    batteryPowered: boolean;
    fuelAvailable: boolean;
}

export const clamp = (value: number, low: number, high: number) =>
    Math.max(low, Math.min(high, value));

export abstract class TurbineEngine {
    readonly state: EngineState = createEngineState();

    /** Runs the start/stop logic and returns true while the engine burns fuel. */
    protected combustion(controls: ControlInputs, environment: EngineEnvironment): boolean {
        const state = this.state;
        const fed =
            !state.failed &&
            environment.fuelAvailable &&
            controls.mixture >= 0.1 &&
            controls.ignition !== "off";
        if (!fed) state.running = false;
        const starter = controls.ignition === "start" && environment.batteryPowered;
        state.cranking = !state.failed && !state.running && starter;
        if (state.cranking && fed && state.highSpool >= 22) state.running = true;
        return state.running;
    }

    /** Steady thrust in newtons, negative for drag, with the lever held. */
    abstract steadyThrust(throttle: number, environment: EngineEnvironment): number;

    /** Puts the engine into the steady state of the lever position. */
    abstract reset(running: boolean, throttle: number, environment: EngineEnvironment): void;

    abstract step(controls: ControlInputs, environment: EngineEnvironment, delta: number): void;
}
