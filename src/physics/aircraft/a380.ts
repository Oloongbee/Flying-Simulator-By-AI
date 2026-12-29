/** Airbus A380-800: aerodynamic, engine, gear and structure data. */
import { mirrored, tailPoint, type GearData, type TransportData } from "../transport/data";

/** One equivalent main position stands for the two wing and two body bogies. */
const gear: GearData = {
    noseZ: -27.9,
    mainZ: 1.9,
    track: 12.5,
    height: 5.2,
    compression: 0.3,
    wheelRadius: 0.7,
    brakeFriction: 0.17,
    steerSlow: 70,
    steerFast: 4,
};

export const A380: TransportData = {
    id: "a380",
    inertiaMass: 380000,
    inertiaRoll: 58e6,
    inertiaPitch: 68e6,
    inertiaYaw: 122e6,
    wingArea: 845,
    span: 79.75,
    chord: 12.3,
    wingY: -1.2,
    fuelPerTank: 16000,
    aero: {
        liftSlope: 5.5,
        liftByElevator: 0.2,
        liftByRate: 5.4,
        liftByTrim: 0.06,
        detents: [
            detent(0, 0.2, 1.22, 0.017, 0.045, 0.07),
            detent(8, 0.45, 1.8, 0.03, 0.047, 0.06),
            detent(17, 0.48, 2.03, 0.064, 0.048, 0.06),
            detent(26, 0.82, 2.2, 0.075, 0.049, 0.07),
            detent(33, 0.98, 2.33, 0.1, 0.05, 0.085),
        ],
        gearDrag: 0.02,
        gearMoment: -0.015,
        spoilerDrag: 0.06,
        spoilerLift: 0.62,
        spoilerMoment: 0.02,
        machCritical: 0.83,
        momentByAlpha: -1.25,
        momentByRate: -22,
        momentByAlphaRate: -3.5,
        momentByElevator: -1.34,
        momentByTrim: 0.5,
        sideByBeta: -0.9,
        sideByRudder: 0.2,
        rollByBeta: -0.18,
        rollByRollRate: -0.46,
        rollByYawRate: 0.1,
        rollByAileron: 0.06,
        rollByRudder: -0.006,
        yawByBeta: 0.15,
        yawByYawRate: -0.3,
        yawByRollRate: -0.1,
        yawByRudder: 0.085,
        yawByAileron: -0.004,
        elevatorLimitSpeed: 230,
        rudderLimitSpeed: 140,
    },
    engine: { kind: "jet", thrust: 296000, fuelIdle: 260, fuelMaximum: 3300, lapse: [1.3, 0.9] },
    enginePositions: [
        [-25.7, -1.6, 3],
        [-14.9, -2.6, -4.6],
        [14.9, -2.6, -4.6],
        [25.7, -1.6, 3],
    ],
    /** Only the inner engines have thrust reversers. */
    reverserEngines: [1, 2],
    gear,
    structure: [
        tailPoint(gear, 26, 11.5),
        { x: 0, y: 3.1, z: 37.5, reason: "terrain", tolerance: 2.2 },
        { x: 0, y: -2.6, z: -31, reason: "terrain", tolerance: 2 },
        { x: 0, y: -0.15, z: -35.2, reason: "terrain", tolerance: 1.5 },
        { x: 0, y: -3.5, z: 0, reason: "terrain", tolerance: 2.5 },
        ...mirrored(14.9, -4.3, -4.6, "terrain", 1.6),
        ...mirrored(25.7, -3.3, 3, "terrain", 1.2),
        ...mirrored(39.9, 1.6, 17, "wingStrike"),
        ...mirrored(15.2, 3.3, 35, "terrain"),
        { x: 0, y: 5.5, z: -20, reason: "terrain", tolerance: 0 },
        { x: 0, y: 18.9, z: 36, reason: "terrain", tolerance: 0 },
    ],
    flapRate: 1.3,
    gearTime: 14,
    positiveLoad: 3.75,
    negativeLoad: -1.5,
};

function detent(
    degrees: number,
    liftAtZero: number,
    liftMaximum: number,
    drag: number,
    inducedFactor: number,
    momentAtZero: number
) {
    return { degrees, liftAtZero, liftMaximum, drag, inducedFactor, momentAtZero };
}
