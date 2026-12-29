/** F-16C, clean: aerodynamic, engine, gear and structure data. */
import { AIRCRAFT_SPECS } from "../../core/aircraft-specs";
import { mirrored, tailPoint, type GearData, type TransportData } from "../transport/data";

const gear: GearData = {
    noseZ: -3.0,
    mainZ: 0.65,
    track: 2.36,
    height: 1.95,
    compression: 0.16,
    wheelRadius: 0.35,
    brakeFriction: 0.34,
    steerSlow: 32,
    steerFast: 3,
};

export const F16: TransportData = {
    id: "f16",
    inertiaMass: 11800,
    inertiaRoll: 14000,
    inertiaPitch: 75700,
    inertiaYaw: 85500,
    wingArea: 27.87,
    span: 9.96,
    chord: 3.45,
    wingY: 0,
    // US gallons: 3200 kg in all.
    fuelPerTank: 526,
    aero: {
        liftSlope: 3.8,
        liftByElevator: 0.2,
        liftByRate: 1.5,
        liftByTrim: 0.02,
        detents: [flaps(0), flaps(1)],
        gearDrag: 0.028,
        gearMoment: -0.01,
        // Leading and trailing edge flaps come down with the gear.
        gearLift: 0.32,
        spoilerDrag: 0.05,
        spoilerLift: 0,
        spoilerMoment: 0,
        machCritical: 0.86,
        waveDrag: { peak: 0.033, peakMach: 1.05, endMach: 1.3, endShare: 0.8 },
        machLiftLoss: 0.2,
        warningFraction: 1,
        momentByAlpha: -0.35,
        momentByRate: -6,
        momentByAlphaRate: -1.5,
        momentByElevator: -1.35,
        momentByTrim: 0.25,
        sideByBeta: -0.9,
        sideByRudder: 0.15,
        rollByBeta: -0.07,
        rollByRollRate: -0.35,
        rollByYawRate: 0.05,
        rollByAileron: 0.06,
        rollByRudder: 0.005,
        yawByBeta: 0.22,
        yawByYawRate: -0.4,
        yawByRollRate: -0.02,
        yawByRudder: 0.09,
        yawByAileron: 0,
        elevatorLimitSpeed: 230,
        rudderLimitSpeed: 160,
    },
    engine: {
        kind: "jet",
        thrust: 76000,
        fuelIdle: 260,
        fuelMaximum: 1750,
        response: 2.2,
        lapse: [0.3, 0.2],
        reheat: {
            thrust: 127000,
            from: AIRCRAFT_SPECS.f16.afterburner ?? 0.85,
            fuel: 8500,
            lapse: [0.15, 0.17],
        },
    },
    enginePositions: [[0, 0, 5.9]],
    gear,
    structure: [
        // Ventral fins and nozzle.
        tailPoint(gear, 5.6, AIRCRAFT_SPECS.f16.attitudes.tailStrike),
        { x: 0, y: 0, z: -8.9, reason: "terrain", tolerance: 1.5 },
        { x: 0, y: -1.05, z: -3.6, reason: "terrain", tolerance: 2 },
        { x: 0, y: -0.9, z: 0, reason: "terrain", tolerance: 2.5 },
        ...mirrored(4.98, 0, 1.6, "wingStrike"),
        ...mirrored(2.8, -0.1, 5.8, "terrain", 1),
        { x: 0, y: 1.5, z: -3.9, reason: "terrain", tolerance: 0 },
        { x: 0, y: 2.93, z: 5.2, reason: "terrain", tolerance: 0 },
    ],
    flapRate: 10,
    gearTime: 4,
    // Far beyond the 9 g the control laws allow.
    positiveLoad: 13,
    negativeLoad: -6,
};

/** The flaps schedule themselves, so there is one configuration (listed twice to blend). */
function flaps(degrees: number) {
    return {
        degrees,
        liftAtZero: 0.05,
        liftMaximum: 1.9,
        drag: 0.022,
        inducedFactor: 0.11,
        momentAtZero: 0,
    };
}
