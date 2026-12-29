/** Turbine transport (jet or turboprop) assembled from a data object. */
import { Vector3 } from "three";
import { AIRCRAFT_SPECS } from "../../core/aircraft-specs";
import type {
    AircraftSpec,
    AircraftState,
    ControlInputs,
    CrashReason,
    TerrainSampler,
} from "../../core/types";
import type { AirData, Airframe, TrimCondition, TrimSolution } from "../airframe";
import { temperatureAt } from "../atmosphere";
import { DEGREES, GRAVITY } from "../c172-data";
import { TransportAerodynamics, type Configuration } from "./aerodynamics";
import type { TransportData } from "./data";
import { clamp, type EngineEnvironment, type TurbineEngine } from "./engine";
import { TransportGear } from "./gear";
import { JetEngine } from "./jet-engine";
import { solveTransportTrim } from "./trim";
import { TurbopropEngine } from "./turboprop-engine";

/** Elevator, aileron and rudder travel: symmetric so the response is linear around neutral. */
const ELEVATOR_TRAVEL = 25 * DEGREES;
const AILERON_TRAVEL = 25 * DEGREES;
const RUDDER_TRAVEL = 28 * DEGREES;
/** Spoiler panels do less while the wing is carrying the aircraft. */
const FLIGHT_SPOILER = 0.55;
/** Per second. */
const GROUND_PITCH_DAMPING = 1.6;

export class TransportAirframe implements Airframe {
    readonly engines;
    readonly gustOffset: number;
    readonly fuelPerTank: number;
    readonly fuelKgPerGallon = 3.04;
    readonly crashSinkRate: number;
    readonly maximumSpin = 6;
    readonly landsOnMains = true;
    readonly force = new Vector3();
    readonly moment = new Vector3();
    readonly rotor = new Vector3();
    readonly gear: TransportGear;
    private readonly spec: AircraftSpec;
    private readonly powerPlants: TurbineEngine[];
    private readonly aerodynamics: TransportAerodynamics;
    private readonly configuration: Configuration = {
        flapAngle: 0,
        gear: 1,
        spoiler: 0,
        elevator: 0,
        trim: 0,
        aileron: 0,
        rudder: 0,
        mach: 0,
    };
    private readonly environment: EngineEnvironment = {
        speed: 0,
        mach: 0,
        density: 1.225,
        onGround: true,
        approachIdle: false,
        batteryPowered: true,
        fuelAvailable: true,
    };
    private groundSpoilers = false;
    private wasOnGround = true;

    constructor(private readonly data: TransportData) {
        this.spec = AIRCRAFT_SPECS[data.id];
        const engine = data.engine;
        this.powerPlants = data.enginePositions.map((_, index) =>
            engine.kind === "jet"
                ? new JetEngine(engine, data.reverserEngines?.includes(index) ?? true)
                : new TurbopropEngine(engine)
        );
        this.engines = this.powerPlants.map((plant) => plant.state);
        this.gustOffset = 0.3 * data.span;
        this.fuelPerTank = data.fuelPerTank;
        this.crashSinkRate = this.spec.touchdown.crash;
        this.aerodynamics = new TransportAerodynamics(data);
        this.gear = new TransportGear(data, this.spec.typicalMass);
    }

    inertia(mass: number, target: Vector3): void {
        const scale = mass / this.data.inertiaMass;
        target.set(
            this.data.inertiaPitch * scale,
            this.data.inertiaYaw * scale,
            this.data.inertiaRoll * scale
        );
    }

    reset(): void {
        this.gear.reset();
        this.aerodynamics.reset();
        this.groundSpoilers = false;
    }

    restingAttitude(mass: number): { height: number; pitch: number } {
        return this.gear.restingAttitude(mass);
    }

    failEngine(index: number): void {
        const engine = this.engines[index];
        if (engine) engine.failed = true;
    }

    startOnGround(state: AircraftState, engineRunning: boolean): void {
        state.flapAngle = 0;
        state.gearPosition = 1;
        this.wasOnGround = true;
        const environment = this.steadyEnvironment(0, 1.225, 0, false);
        environment.onGround = true;
        for (const plant of this.powerPlants) plant.reset(engineRunning, 0, environment);
    }

    private steadyEnvironment(
        speed: number,
        density: number,
        altitude: number,
        approachIdle: boolean
    ): EngineEnvironment {
        return {
            speed,
            mach: speed / Math.sqrt(401.87 * temperatureAt(altitude)),
            density,
            onGround: false,
            approachIdle,
            batteryPowered: true,
            fuelAvailable: true,
        };
    }

    startInAir(state: AircraftState, condition: TrimCondition): TrimSolution {
        const { speed, density, altitude, flaps, gearDown, throttle } = condition;
        const environment = this.steadyEnvironment(speed, density, altitude, flaps > 0 || gearDown);
        for (const plant of this.powerPlants) {
            plant.reset(condition.engineRunning, throttle, environment);
        }
        state.flapAngle = flaps;
        state.gearPosition = gearDown ? 1 : 0;
        this.wasOnGround = false;
        return this.solveSteady(condition);
    }

    solveSteady(condition: TrimCondition): TrimSolution {
        const { speed, density, altitude, flaps, gearDown, throttle } = condition;
        const environment = this.steadyEnvironment(speed, density, altitude, flaps > 0 || gearDown);
        let thrust = 0;
        let thrustMoment = 0;
        for (let index = 0; index < this.powerPlants.length; index++) {
            const each = condition.engineRunning
                ? this.powerPlants[index].steadyThrust(throttle, environment)
                : 0;
            thrust += each;
            thrustMoment -= this.data.enginePositions[index][1] * each;
        }
        return solveTransportTrim(this.data, {
            speed,
            density,
            mach: environment.mach,
            flapAngle: flaps,
            gear: gearDown ? 1 : 0,
            weight: condition.mass * GRAVITY,
            thrust,
            thrustMoment,
        });
    }

    updateSystems(state: AircraftState, controls: ControlInputs, delta: number): void {
        const { battery, alternator } = controls.switches;
        let cranking = false;
        let generating = false;
        let burned = 0;
        for (const engine of this.engines) {
            cranking ||= engine.cranking;
            generating ||= engine.running;
            burned += (engine.fuelFlow * delta) / 3600;
        }
        const charging = alternator && generating;
        state.busVoltage = cranking ? 22 : charging ? 28 : battery ? 24 : 0;
        state.batteryCurrent = cranking ? -250 : charging ? 8 : battery ? -30 : 0;
        state.fuelLeft = Math.max(0, state.fuelLeft - burned / 2);
        state.fuelRight = Math.max(0, state.fuelRight - burned / 2);

        const mains = state.wheels[1].onGround || state.wheels[2].onGround;
        if (state.busVoltage > 0) {
            const step = this.data.flapRate * delta;
            state.flapAngle += clamp(controls.flapLever - state.flapAngle, -step, step);
            const lever = controls.gearDown || mains ? 1 : 0;
            const travel = delta / this.data.gearTime;
            state.gearPosition += clamp(lever - state.gearPosition, -travel, travel);
        }

        const idle = controls.throttle < 0.1;
        const touchdown = mains && !this.wasOnGround;
        this.wasOnGround = mains;
        if (controls.spoilersArmed && idle && mains && (touchdown || state.groundSpeed > 60)) {
            this.groundSpoilers = true;
        }
        if (controls.throttle > 0.2 || (!controls.spoilersArmed && !mains)) {
            this.groundSpoilers = false;
        }
        const spoiler = this.groundSpoilers ? 1 : clamp(controls.speedBrake, 0, 1);
        const rate = (this.groundSpoilers ? 1.6 : 0.6) * delta;
        state.spoilerPosition += clamp(spoiler - state.spoilerPosition, -rate, rate);
    }

    computeLoads(state: AircraftState, controls: ControlInputs, air: AirData, delta: number): void {
        const environment = this.environment;
        const mains = state.wheels[1].onGround || state.wheels[2].onGround;
        environment.speed = air.u;
        environment.mach =
            Math.hypot(air.u, air.v, air.w) / Math.sqrt(401.87 * temperatureAt(state.position.y));
        environment.density = air.density;
        environment.onGround = mains;
        environment.approachIdle = state.flapAngle > 0.5 || state.gearPosition > 0.5;
        environment.batteryPowered = controls.switches.battery;
        environment.fuelAvailable = state.fuelLeft + state.fuelRight > 0;

        const config = this.configuration;
        config.flapAngle = state.flapAngle;
        config.gear = state.gearPosition;
        config.spoiler = state.spoilerPosition * (mains ? 1 : FLIGHT_SPOILER);
        config.elevator = -controls.elevator * ELEVATOR_TRAVEL;
        config.trim = controls.elevatorTrim;
        config.aileron = controls.aileron;
        config.rudder = controls.rudder;
        config.mach = environment.mach;
        state.surfaces.elevator = config.elevator;
        state.surfaces.aileron = controls.aileron * AILERON_TRAVEL;
        state.surfaces.rudder = -controls.rudder * RUDDER_TRAVEL;

        const loads = this.aerodynamics.compute(air, config, delta);
        this.force.set(loads.right, -loads.down, -loads.forward);
        this.moment.set(loads.pitch, -loads.yaw, -loads.roll);
        this.rotor.set(0, 0, 0);
        // Struts and tyres resist rotating on the main wheels, which keeps take-off rotation calm.
        if (mains) this.moment.x -= GROUND_PITCH_DAMPING * this.data.inertiaPitch * air.q;
        const turboprop = this.data.engine.kind === "turboprop";
        for (let index = 0; index < this.powerPlants.length; index++) {
            const plant = this.powerPlants[index];
            plant.step(controls, environment, delta);
            const [x, y] = this.data.enginePositions[index];
            const thrust = plant.state.thrust;
            this.force.z -= thrust;
            this.moment.x -= y * thrust;
            this.moment.y += x * thrust;
            if (turboprop) {
                // Torque reaction, P-factor and a little gyroscopic momentum.
                const torque = plant.state.torque * 45;
                this.moment.z += torque * 0.03;
                this.moment.y += Math.max(0, thrust) * 0.15 * Math.sin(this.aerodynamics.alpha);
                this.rotor.z -= (plant.state.revolutionsPerMinute * Math.PI * 4) / 30;
            }
        }
    }

    computeGear(
        terrain: TerrainSampler,
        state: AircraftState,
        controls: ControlInputs,
        delta: number
    ): void {
        this.gear.step(terrain, state, controls, this.spec.typicalMass, delta);
    }

    wheelClearance(state: AircraftState, terrain: TerrainSampler): number {
        return this.gear.clearance(state, terrain);
    }

    indicate(state: AircraftState, pitot: number, speed: number): void {
        state.indicatedAirspeed = pitot;
        const flying = state.onGround ? 0 : clamp((speed - 25) / 10, 0, 1);
        const { alpha, warningAlpha, stallAlpha, stalled } = this.aerodynamics;
        const buffetStart = warningAlpha + 0.4 * (stallAlpha - warningAlpha);
        const mach = this.spec.speeds.maximumMach;
        const machBuffet = mach === null ? 0 : clamp((state.mach - mach - 0.01) / 0.04, 0, 1);
        const stallBuffet = clamp((alpha - buffetStart) / (stallAlpha - buffetStart), 0, 1);
        state.stallWarning = clamp((alpha - warningAlpha + 0.012) / 0.024, 0, 1) * flying;
        state.buffet = Math.max(stallBuffet * flying, machBuffet);
        state.stalled = stalled > 0.35 && flying > 0;
    }

    calibratedFromIndicated(knots: number): number {
        return knots;
    }

    exceededLimit(state: AircraftState, loadFactor: number): CrashReason | null {
        if (loadFactor > this.data.positiveLoad || loadFactor < this.data.negativeLoad) {
            return "overstress";
        }
        const { neverExceed, maximumMach } = this.spec.speeds;
        if (state.indicatedAirspeed > 1.12 * neverExceed) return "overspeed";
        if (maximumMach !== null && state.mach > maximumMach + 0.06) return "overspeed";
        return null;
    }
}
