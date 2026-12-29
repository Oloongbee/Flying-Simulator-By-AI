/** Text of the aircraft dependent gauges. */
import type { AircraftSpec, AircraftState, ControlInputs } from "../core/types";
import { detentAt } from "../game/aircraft-profile";

export function powerField(spec: AircraftSpec, state: AircraftState, controls: ControlInputs) {
    const lever = `${Math.round(controls.throttle * 100)}%`;
    if (spec.engineKind === "piston") {
        return `${lever} · ${Math.round(state.engine.revolutionsPerMinute / 10) * 10 || 0}`;
    }
    const jet = spec.engineKind === "turbofan";
    let total = 0;
    let reverser = 0;
    let failed = "";
    let working = 0;
    for (const [index, engine] of state.engines.entries()) {
        if (engine.failed) {
            failed += `　${index + 1} 发停车`;
            continue;
        }
        working++;
        total += jet ? engine.lowSpool : engine.torque;
        reverser = Math.max(reverser, engine.reverser);
    }
    const value = `${Math.round(total / Math.max(1, working))}%${failed}`;
    // Only a burning afterburner drinks this much.
    if (spec.afterburner !== null && state.engine.fuelFlow > 2500) return `加力 · ${value}`;
    return reverser > 0.1 || controls.reverseThrust > 0.1
        ? `反推 · ${value}`
        : `${lever} · ${value}`;
}

export function flapField(spec: AircraftSpec, state: AircraftState, controls: ControlInputs) {
    if (spec.id === "c172") return String(Math.round(state.flapAngle) || 0);
    const label = detentAt(spec, controls.flapLever).label;
    const moving = Math.abs(state.flapAngle - controls.flapLever) > 0.5;
    return moving ? `→ ${label}` : label;
}

export function gearField(state: AircraftState, controls: ControlInputs) {
    if (state.gearPosition >= 0.99 && controls.gearDown) return "放下";
    if (state.gearPosition <= 0.01 && !controls.gearDown) return "收起";
    return "移动中";
}

export function speedBrakeField(state: AircraftState, controls: ControlInputs) {
    if (controls.speedBrake > 0.05 || state.spoilerPosition > 0.05) {
        return `${Math.round(Math.max(controls.speedBrake, state.spoilerPosition) * 100)}%`;
    }
    return controls.spoilersArmed ? "预位" : "收起";
}
