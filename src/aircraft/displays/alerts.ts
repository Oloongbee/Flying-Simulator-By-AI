/** Warnings and memos of the engine displays. */
import type { CockpitUpdate } from "../../core/types";
import { type FlightData, KILOGRAMS_PER_GALLON } from "./flight-data";
import { COLOR } from "./kit";
import type { DisplayStyle } from "./types";

export interface Message {
    text: string;
    color: string;
}

const message = (text: string, color: string): Message => ({ text, color });
const STALL = message("STALL", COLOR.red);
const OVERSPEED = message("OVERSPEED", COLOR.red);
const GEAR = {
    airbus: message("L/G GEAR NOT DOWN", COLOR.red),
    boeing: message("CONFIG GEAR", COLOR.red),
    proline: message("GEAR", COLOR.red),
};
const AUTOPILOT_OFF = message("AP OFF", COLOR.amber);
const FUEL_LOW = message("FUEL QTY LOW", COLOR.amber);
const REVERSE = message("REV DEPLOYED", COLOR.green);
const PARK = message("PARK BRK", COLOR.green);
const PARK_CAUTION = message("PARK BRK SET", COLOR.amber);
const ARMED = {
    airbus: message("GND SPLRS ARMED", COLOR.green),
    boeing: message("SPEEDBRAKE ARMED", COLOR.green),
    proline: message("SPLRS ARMED", COLOR.green),
};
const BRAKES = message("SPEED BRK", COLOR.green);
const BRAKES_CAUTION = message("SPEEDBRAKE EXT", COLOR.amber);
const GEAR_DOWN = message("LDG GEAR DN", COLOR.green);
const FLAPS_FULL = message("FLAPS FULL", COLOR.green);

/** Fills `list` in order of priority and returns it. */
export function collectMessages(
    list: Message[],
    update: CockpitUpdate,
    data: FlightData,
    style: DisplayStyle
): Message[] {
    const { state, controls, spec } = update;
    list.length = 0;
    if (data.stall) list.push(STALL);
    if (data.overspeed) list.push(OVERSPEED);
    const landingFlaps = state.flapAngle >= spec.flaps.base - 0.5;
    if (!state.onGround && spec.retractableGear && state.gearPosition < 0.99) {
        if (data.radioFeet < 750 && landingFlaps) list.push(GEAR[style]);
    }
    const fuel = (state.fuelLeft + state.fuelRight) * KILOGRAMS_PER_GALLON;
    if (fuel < spec.typicalMass * 0.03) list.push(FUEL_LOW);
    if (controls.reverseThrust > 0.05 && state.engines.some((e) => e.reverser > 0.95))
        list.push(REVERSE);
    if (controls.parkingBrake) list.push(style === "boeing" ? PARK_CAUTION : PARK);
    if (controls.spoilersArmed) list.push(ARMED[style]);
    if (controls.speedBrake > 0.05) {
        const caution = state.engine.lowSpool > 60 || data.radioFeet < 800;
        list.push(caution && !state.onGround ? BRAKES_CAUTION : BRAKES);
    }
    if (style === "airbus") {
        if (state.gearPosition > 0.99 && !state.onGround) list.push(GEAR_DOWN);
        if (state.flapAngle >= spec.flaps.landing - 0.5) list.push(FLAPS_FULL);
        if (!update.autoflight.autopilot && !state.onGround) list.push(AUTOPILOT_OFF);
    }
    return list;
}
