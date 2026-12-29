/** Data that describes one turbine transport. Angles in radians unless noted. */
import type { AircraftId, CrashReason } from "../../core/types";

export interface Detent {
    /** Flap angle in degrees at this lever position. */
    degrees: number;
    liftAtZero: number;
    liftMaximum: number;
    drag: number;
    inducedFactor: number;
    momentAtZero: number;
}

export interface AeroData {
    liftSlope: number;
    liftByElevator: number;
    liftByRate: number;
    liftByTrim: number;
    detents: Detent[];
    gearDrag: number;
    gearMoment: number;
    /** Lift added with the gear down by flaps that move themselves. */
    gearLift?: number;
    spoilerDrag: number;
    spoilerLift: number;
    spoilerMoment: number;
    /** Mach number where compressibility drag starts to rise. */
    machCritical: number;
    /**
     * Transonic drag of a supersonic aircraft: rises from `machCritical` to `peak` at `peakMach`
     * and falls to `endShare` of it at `endMach`. Without it the airliner drag rise applies.
     */
    waveDrag?: { peak: number; peakMach: number; endMach: number; endShare: number };
    /** Loss of maximum lift per unit of Mach above 0.3 (airliners 0.7). */
    machLiftLoss?: number;
    /** Share of the maximum lift at which the stall warning starts (0.9). */
    warningFraction?: number;
    momentByAlpha: number;
    momentByRate: number;
    momentByAlphaRate: number;
    momentByElevator: number;
    /** Pitching moment coefficient at full trim. */
    momentByTrim: number;
    sideByBeta: number;
    sideByRudder: number;
    rollByBeta: number;
    rollByRollRate: number;
    rollByYawRate: number;
    /** At full control deflection, as are the other aileron and rudder terms. */
    rollByAileron: number;
    rollByRudder: number;
    yawByBeta: number;
    yawByYawRate: number;
    yawByRollRate: number;
    yawByRudder: number;
    yawByAileron: number;
    /** True airspeed (m/s) at which aerodynamic loads halve the elevator deflection. */
    elevatorLimitSpeed: number;
    /** True airspeed (m/s) at which the rudder limiter halves the authority. */
    rudderLimitSpeed: number;
}

export interface JetData {
    kind: "jet";
    /** Static sea level thrust per engine, newtons. */
    thrust: number;
    /** US gallons per hour per engine. */
    fuelIdle: number;
    fuelMaximum: number;
    /** Faster spool than an airliner fan. */
    response?: number;
    /** [a, b] of the thrust factor 1 - a M + b M². */
    lapse?: [number, number];
    /** Afterburner: lever position `from` gives full dry thrust, 1 gives `thrust`. */
    reheat?: { thrust: number; from: number; fuel: number; lapse: [number, number] };
}

export interface TurbopropData {
    kind: "turboprop";
    /** Flat rated shaft power per engine, watts. */
    power: number;
    governedSpeed: number;
    propellerDiameter: number;
    fuelIdle: number;
    fuelMaximum: number;
}

export interface GearData {
    noseZ: number;
    mainZ: number;
    /** Distance between the main wheel contact points. */
    track: number;
    /** Metres from the CG down to the ground when standing. */
    height: number;
    /** Strut compression at the typical mass. */
    compression: number;
    wheelRadius: number;
    brakeFriction: number;
    /** Nose wheel angle at walking speed and at high speed. */
    steerSlow: number;
    steerFast: number;
}

export interface StructurePoint {
    x: number;
    y: number;
    z: number;
    reason: CrashReason;
    /** Contact speed (m/s) the structure survives; 0 means any touch is fatal. */
    tolerance: number;
}

export interface TransportData {
    id: Exclude<AircraftId, "c172">;
    inertiaMass: number;
    inertiaRoll: number;
    inertiaPitch: number;
    inertiaYaw: number;
    wingArea: number;
    span: number;
    chord: number;
    /** Body y of the wing, for ground effect. */
    wingY: number;
    fuelPerTank: number;
    aero: AeroData;
    engine: JetData | TurbopropData;
    /** Body positions of the engines, left to right. */
    enginePositions: [number, number, number][];
    /** Indices of the engines with a thrust reverser; all of them when omitted. */
    reverserEngines?: number[];
    gear: GearData;
    structure: StructurePoint[];
    /** Degrees per second of the flap drive. */
    flapRate: number;
    gearTime: number;
    positiveLoad: number;
    negativeLoad: number;
}

/** Tail skid height that touches at `strike` degrees of pitch with extended struts. */
export function tailPoint(gear: GearData, z: number, strike: number): StructurePoint {
    const extended = -gear.height - gear.compression;
    const y = extended + (z - gear.mainZ) * Math.tan((strike * Math.PI) / 180);
    return { x: 0, y, z, reason: "terrain", tolerance: 2.6 };
}

/** The same point on both sides. */
export function mirrored(
    x: number,
    y: number,
    z: number,
    reason: CrashReason,
    tolerance = 0
): StructurePoint[] {
    return [
        { x: -x, y, z, reason, tolerance },
        { x, y, z, reason, tolerance },
    ];
}
