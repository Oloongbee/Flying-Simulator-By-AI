/** The Cessna 172S: strip wing, piston engine and fixed gear behind the Airframe interface. */
import { Vector3 } from "three";
import type { AircraftState, ControlInputs, CrashReason, TerrainSampler } from "../core/types";
import { Aerodynamics, type AeroInput } from "./aerodynamics";
import type { AirData, Airframe, TrimCondition, TrimSolution } from "./airframe";
import { calibratedFromIndicated, indicatedFromCalibrated } from "./atmosphere";
import { AIRCRAFT, FIN, PROPELLER, TAIL, WING } from "./c172-data";
import { createDefaultControls } from "./controls";
import { Engine } from "./engine";
import { LandingGear } from "./landing-gear";
import { updateSystems } from "./systems";
import { solveTrim } from "./trim";

export class C172Airframe implements Airframe {
    private readonly engine = new Engine();
    private readonly aerodynamics = new Aerodynamics();
    readonly gear = new LandingGear();
    readonly engines = [this.engine.state];
    readonly gustOffset = 3.5;
    readonly fuelPerTank = AIRCRAFT.usableFuelPerTank;
    readonly fuelKgPerGallon = AIRCRAFT.fuelKgPerGallon;
    readonly crashSinkRate = 1000;
    readonly landsOnMains = false;
    readonly maximumSpin = Infinity;
    readonly force = new Vector3();
    readonly moment = new Vector3();
    readonly rotor = new Vector3();

    private readonly aeroInput: AeroInput = {
        u: 0,
        v: 0,
        w: 0,
        p: 0,
        q: 0,
        r: 0,
        leftGust: { u: 0, w: 0 },
        rightGust: { u: 0, w: 0 },
        density: 1.225,
        flapAngle: 0,
        aileron: 0,
        elevator: 0,
        rudder: 0,
        thrust: 0,
        shaftTorque: 0,
        wingHeight: 100,
    };

    inertia(mass: number, target: Vector3): void {
        const scale = mass / AIRCRAFT.defaultMass;
        target.set(
            AIRCRAFT.inertiaPitch * scale,
            AIRCRAFT.inertiaYaw * scale,
            AIRCRAFT.inertiaRoll * scale
        );
    }

    reset(): void {
        this.gear.reset();
        this.aerodynamics.reset();
    }

    failEngine(index: number): void {
        if (index === 0) this.engine.state.failed = true;
    }

    startOnGround(state: AircraftState, engineRunning: boolean): void {
        state.flapAngle = 0;
        this.engine.reset(engineRunning, engineRunning ? 650 : 0);
    }

    restingAttitude(mass: number): { height: number; pitch: number } {
        return LandingGear.restingAttitude(mass);
    }

    /** Spins the propeller to its equilibrium speed and balances the aircraft. */
    private settle(engine: Engine, aerodynamics: Aerodynamics, condition: TrimCondition) {
        const { speed, density, throttle, engineRunning, flaps, mass } = condition;
        engine.reset(engineRunning, engineRunning ? 1500 + 1100 * throttle : 700);
        const controls = createDefaultControls();
        controls.throttle = throttle;
        if (!engineRunning) controls.ignition = "off";
        for (let step = 0; step < 480; step++) {
            engine.step(controls, speed, density, 24, engineRunning, 1 / 120);
        }
        return solveTrim(
            aerodynamics,
            mass,
            speed,
            density,
            flaps,
            engine.state.thrust,
            engine.shaftTorque
        );
    }

    startInAir(state: AircraftState, condition: TrimCondition): TrimSolution {
        const trim = this.settle(this.engine, this.aerodynamics, condition);
        const running = condition.engineRunning;
        this.engine.state.oilTemperature = running ? 180 : 60;
        this.engine.state.exhaustGasTemperature = running ? 1300 : 60;
        this.aerodynamics.reset(trim.downwash);
        state.flapAngle = condition.flaps;
        return trim;
    }

    solveSteady(condition: TrimCondition): TrimSolution {
        return this.settle(new Engine(), new Aerodynamics(), condition);
    }

    updateSystems(state: AircraftState, controls: ControlInputs, delta: number): void {
        updateSystems(state, controls, delta);
    }

    computeLoads(state: AircraftState, controls: ControlInputs, air: AirData, delta: number): void {
        const input = this.aeroInput;
        input.u = air.u;
        input.v = air.v;
        input.w = air.w;
        input.p = air.p;
        input.q = air.q;
        input.r = air.r;
        input.leftGust = air.leftGust;
        input.rightGust = air.rightGust;
        this.engine.step(
            controls,
            input.u,
            air.density,
            state.busVoltage,
            state.fuelLeft + state.fuelRight > 0,
            delta
        );

        const deflection =
            -controls.elevator * (controls.elevator > 0 ? TAIL.elevatorUp : TAIL.elevatorDown);
        state.surfaces.elevator = deflection;
        state.surfaces.aileron = controls.aileron * WING.aileronTravel;
        state.surfaces.rudder = -controls.rudder * FIN.rudderTravel;
        input.density = air.density;
        input.flapAngle = state.flapAngle;
        input.aileron = controls.aileron;
        input.elevator = deflection - controls.elevatorTrim * TAIL.trimTravel;
        input.rudder = controls.rudder * FIN.rudderTravel;
        input.thrust = this.engine.state.thrust;
        input.shaftTorque = this.engine.state.running
            ? this.engine.shaftTorque
            : this.engine.propellerTorque;
        input.wingHeight = air.height + AIRCRAFT.wingHeight;
        const loads = this.aerodynamics.compute(input, delta);
        this.force.set(loads.right, -loads.down, -loads.forward);
        this.moment.set(loads.pitch, -loads.yaw, -loads.roll);
        // The propeller spins about -Z.
        const momentum =
            (PROPELLER.inertia * this.engine.state.revolutionsPerMinute * Math.PI) / 30;
        this.rotor.set(0, 0, -momentum);
    }

    computeGear(
        terrain: TerrainSampler,
        state: AircraftState,
        controls: ControlInputs,
        delta: number
    ): void {
        this.gear.step(
            terrain,
            state.position,
            state.orientation,
            state.velocity,
            state.angularVelocity,
            controls,
            state.wheels,
            delta
        );
    }

    wheelClearance(state: AircraftState, terrain: TerrainSampler): number {
        return this.gear.wheelClearance(state.position, state.orientation, terrain);
    }

    indicate(state: AircraftState, pitot: number, speed: number): void {
        state.indicatedAirspeed = indicatedFromCalibrated(pitot, state.flapAngle);
        const flying = Math.min(1, Math.max(0, (speed - 14) / 6));
        const margin = this.aerodynamics.stallMargin;
        state.stallWarning = Math.min(1, Math.max(0, (margin + 0.085) / 0.05)) * flying;
        state.buffet = Math.min(1, Math.max(0, (margin + 0.04) / 0.07)) * flying;
        state.stalled = this.aerodynamics.separation > 0.35 && flying > 0;
    }

    calibratedFromIndicated(knots: number, flaps: number): number {
        return calibratedFromIndicated(knots, flaps);
    }

    exceededLimit(state: AircraftState, loadFactor: number): CrashReason | null {
        if (loadFactor > 5.7 || loadFactor < -2.3) return "overstress";
        if (state.indicatedAirspeed > 1.1 * AIRCRAFT.neverExceedKnots) return "overspeed";
        return null;
    }
}
