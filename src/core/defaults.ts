/** Fresh instances of shared state objects, used by the physics, the autopilot, tests and dev pages. */
import type { AircraftSpec, AutoflightState, EngineState } from "./types";

export function createEngineState(): EngineState {
    return {
        running: false,
        failed: false,
        cranking: false,
        revolutionsPerMinute: 0,
        powerFraction: 0,
        fuelFlow: 0,
        exhaustGasTemperature: 60,
        oilTemperature: 60,
        oilPressure: 0,
        thrust: 0,
        propellerAngle: 0,
        lowSpool: 0,
        highSpool: 0,
        torque: 0,
        reverser: 0,
    };
}

export function createAutoflightState(spec: AircraftSpec): AutoflightState {
    return {
        available: spec.autoflight,
        autopilot: false,
        autothrottle: false,
        lateralMode: "off",
        verticalMode: "off",
        approachArmed: false,
        targetHeading: 0,
        targetAltitude: 3000,
        targetVerticalSpeed: 0,
        targetSpeed: spec.speeds.pattern,
        directorPitch: 0,
        directorBank: 0,
    };
}
