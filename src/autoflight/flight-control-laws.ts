/** Turns pilot (or autopilot) controls into surface commands for the flight model. */
import type { AircraftSpec, AircraftState, ControlInputs } from "../core/types";
import { NormalLaw } from "./a320-law";
import { FighterLaw } from "./fighter-law";
import { controlLink, yawDamper } from "./inner-loops";
import { approach, clamp, Plant } from "./plant";

export class FlightControlLaws {
    private readonly plant: Plant;
    private readonly normal: NormalLaw | FighterLaw | null;
    private airWeight = 0;
    private trimAssist = 0;
    private heldElevator = 0;
    private heldTime = 0;

    constructor(readonly spec: AircraftSpec) {
        this.plant = new Plant(spec);
        const fighter = spec.flyByWire === "fighter";
        this.normal = fighter ? new FighterLaw(spec) : spec.flyByWire ? new NormalLaw(spec) : null;
    }

    /** Call after every flight model reset. */
    reset(aircraft: AircraftState): void {
        this.airWeight = aircraft.onGround ? 0 : 1;
        this.trimAssist = 0;
        this.heldTime = 0;
        this.normal?.reset(aircraft);
    }

    /** Reads `pilot`, writes `output`. The two objects must be different. */
    apply(
        pilot: ControlInputs,
        aircraft: AircraftState,
        output: ControlInputs,
        delta: number
    ): void {
        Object.assign(output, pilot);
        if (this.spec.aircraftClass === "light") return;
        const link = controlLink(pilot);
        const plant = this.plant.update(aircraft);
        if (link.autopilot) {
            this.trimAssist = 0;
            this.normal?.follow(aircraft, output.elevator, output.elevatorTrim);
        } else if (this.normal) {
            this.normal.apply(pilot, aircraft, output, plant, delta);
        } else {
            this.augment(pilot, aircraft, output, plant, delta);
        }
        output.rudder = clamp(output.rudder + pilot.rudderTrim, -1, 1);
        link.elevator = output.elevator;
        link.trim = output.elevatorTrim;
    }

    /** Conventional controls: softer at speed, yaw damper and a gentle trim help. */
    private augment(
        pilot: ControlInputs,
        aircraft: AircraftState,
        output: ControlInputs,
        plant: Plant,
        delta: number
    ): void {
        const airborne = !aircraft.onGround;
        this.airWeight = approach(this.airWeight, airborne ? 1 : 0, delta / 2);
        const ratio = this.spec.speeds.pattern / Math.max(aircraft.indicatedAirspeed, 1);
        let elevator = pilot.elevator * clamp(ratio * ratio, 0.35, 1);
        elevator -= 0.6 * Math.max(0, aircraft.loadFactor - 1.9);
        elevator += 0.6 * Math.max(0, -0.2 - aircraft.loadFactor);
        output.elevator = clamp(elevator, -1, 1);
        output.aileron = pilot.aileron * clamp(ratio, 0.5, 1);
        const damper = yawDamper(aircraft, plant) * (1 - Math.abs(pilot.rudder));
        output.rudder = clamp(pilot.rudder + damper * this.airWeight, -1, 1);

        const steady =
            airborne &&
            aircraft.heightAboveGround > 15.24 &&
            Math.abs(pilot.elevator) > 0.08 &&
            Math.abs(pilot.elevator - this.heldElevator) < 0.03;
        this.heldTime = steady ? this.heldTime + delta : 0;
        if (!steady) this.heldElevator = pilot.elevator;
        if (this.heldTime > 1.5) {
            this.trimAssist += Math.sign(pilot.elevator) * 0.012 * delta;
            this.trimAssist = clamp(this.trimAssist, -0.3, 0.3);
        }
        if (!airborne) this.trimAssist = approach(this.trimAssist, 0, 0.1 * delta);
        output.elevatorTrim = clamp(pilot.elevatorTrim + this.trimAssist, -1, 1);
    }
}
