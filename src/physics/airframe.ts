/** What FlightModel needs from one aircraft type. Body axes are three.js: x right, y up, z aft. */
import type { Vector3 } from "three";
import type {
    AircraftState,
    ControlInputs,
    CrashReason,
    EngineState,
    TerrainSampler,
} from "../core/types";

/** Motion relative to the air: forward / right / down speeds and roll / pitch / yaw rates. */
export interface AirData {
    u: number;
    v: number;
    w: number;
    p: number;
    q: number;
    r: number;
    leftGust: { u: number; w: number };
    rightGust: { u: number; w: number };
    density: number;
    /** Metres of the centre of gravity above the terrain. */
    height: number;
}

export interface TrimCondition {
    /** True airspeed, m/s. */
    speed: number;
    density: number;
    altitude: number;
    flaps: number;
    gearDown: boolean;
    throttle: number;
    engineRunning: boolean;
    mass: number;
}

export interface TrimSolution {
    /** Radians. */
    pitch: number;
    climbAngle: number;
    /** Control value, may exceed -1 … 1 when out of authority. */
    elevatorTrim: number;
}

export interface GroundContacts {
    /** World frame force and moment about the CG. */
    readonly force: Vector3;
    readonly moment: Vector3;
    crash: CrashReason | null;
}

export interface Airframe {
    readonly engines: EngineState[];
    /** Half distance between the two wind probes. */
    readonly gustOffset: number;
    readonly fuelPerTank: number;
    readonly fuelKgPerGallon: number;
    /** Body rates beyond this are clipped so that a tumble can never run off. */
    readonly maximumSpin: number;
    /** A nose wheel contact alone does not count as having landed. */
    readonly landsOnMains: boolean;
    /** Sink rate in feet per minute that breaks the aircraft. */
    readonly crashSinkRate: number;
    /** Aerodynamic and thrust force and moment in body axes, written by `computeLoads`. */
    readonly force: Vector3;
    readonly moment: Vector3;
    /** Angular momentum of the rotating parts, body axes. */
    readonly rotor: Vector3;
    readonly gear: GroundContacts;
    /** Writes pitch, yaw and roll inertia into x, y, z. */
    inertia(mass: number, target: Vector3): void;
    reset(): void;
    /** Stops one engine for good; only a reset repairs it. */
    failEngine(index: number): void;
    startOnGround(state: AircraftState, engineRunning: boolean): void;
    restingAttitude(mass: number): { height: number; pitch: number };
    /** Sets engines, flaps and gear for flight and returns the trimmed attitude. */
    startInAir(state: AircraftState, condition: TrimCondition): TrimSolution;
    /** Steady trim solution without touching the running aircraft. */
    solveSteady(condition: TrimCondition): TrimSolution;
    updateSystems(state: AircraftState, controls: ControlInputs, delta: number): void;
    computeLoads(state: AircraftState, controls: ControlInputs, air: AirData, delta: number): void;
    computeGear(
        terrain: TerrainSampler,
        state: AircraftState,
        controls: ControlInputs,
        delta: number
    ): void;
    wheelClearance(state: AircraftState, terrain: TerrainSampler): number;
    /** Indicated airspeed, stall warning and buffet. `pitot` is calibrated knots along the nose. */
    indicate(state: AircraftState, pitot: number, speed: number): void;
    calibratedFromIndicated(knots: number, flaps: number): number;
    exceededLimit(state: AircraftState, aerodynamicLoadFactor: number): CrashReason | null;
}
