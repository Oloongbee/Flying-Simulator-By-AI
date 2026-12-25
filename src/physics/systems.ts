/** Electrical bus, flap motor and fuel burn. */
import type { AircraftState, ControlInputs } from "../core/types";

export function updateSystems(state: AircraftState, controls: ControlInputs, delta: number): void {
    const engine = state.engine;
    const { battery, alternator } = controls.switches;
    const charging = alternator && engine.revolutionsPerMinute > 1000;
    state.busVoltage = charging ? 28 : battery ? 24 : 0;
    if (engine.cranking) state.busVoltage = 21;
    const lights = controls.switches.landingLight ? 8 : 0;
    const load = 6 + lights + (controls.switches.fuelPump ? 3 : 0);
    state.batteryCurrent = engine.cranking ? -150 : charging ? 4 : battery ? -load : 0;
    if (state.busVoltage > 0) {
        const step = 5 * delta;
        const difference = controls.flapLever - state.flapAngle;
        state.flapAngle += Math.max(-step, Math.min(step, difference));
    }
    const burned = (engine.fuelFlow * delta) / 3600 / 2;
    state.fuelLeft = Math.max(0, state.fuelLeft - burned);
    state.fuelRight = Math.max(0, state.fuelRight - burned);
}
