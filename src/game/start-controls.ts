/** Cockpit control positions at the start of a scenario. */
import { AIRCRAFT_SPECS } from "../core/aircraft-specs";
import type { ControlInputs } from "../core/types";
import { createDefaultControls } from "../physics/flight-model";
import type { ScenarioSetup } from "./scenarios";

export function startControls(setup: ScenarioSetup, airThrottle = 0): ControlInputs {
    const spec = AIRCRAFT_SPECS[setup.aircraft];
    const controls = createDefaultControls();
    const { start } = setup;
    const running = start.kind === "air" || start.engineRunning;
    const night = setup.timeOfDay === "night";
    Object.assign(controls, {
        elevator: 0,
        aileron: 0,
        rudder: 0,
        elevatorTrim: 0,
        brakeLeft: 0,
        brakeRight: 0,
        // Turbine engines have no mixture knob to set.
        mixture: running || spec.engineKind !== "piston" ? 1 : 0,
        ignition: running ? "both" : "off",
        parkingBrake: start.kind === "ground" && spec.engineKind !== "none",
        throttle: start.kind === "air" ? airThrottle : 0,
        flapLever: start.kind === "air" ? start.flaps : running ? spec.flaps.takeoff : 0,
        gearDown: start.kind === "air" ? start.gearDown : true,
        speedBrake: 0,
        spoilersArmed: false,
        reverseThrust: 0,
        rudderTrim: 0,
    } satisfies Partial<ControlInputs>);
    Object.assign(controls.switches, {
        battery: running,
        alternator: running,
        avionics: running,
        fuelPump: false,
        beacon: running,
        strobe: running,
        navigationLights: running,
        landingLight: running && night,
    });
    return controls;
}
