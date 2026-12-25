/** Cessna 172S constants. Aerodynamic axes: forward / right / down, metres from the CG. */
export const DEGREES = Math.PI / 180;
export const KNOT = 0.514444;
export const FOOT = 0.3048;
export const GRAVITY = 9.80665;

export const AIRCRAFT = {
    defaultMass: 1111,
    maxMass: 1157,
    inertiaRoll: 1285,
    inertiaPitch: 1825,
    inertiaYaw: 2667,
    wingArea: 16.17,
    wingSpan: 11,
    chord: 1.494,
    wingHeight: 0.65,
    usableFuelPerTank: 26.5,
    fuelKgPerGallon: 2.72,
    neverExceedKnots: 163,
};

export interface WingStrip {
    /** Distance of the strip centre from the plane of symmetry. */
    span: number;
    area: number;
    /** Geometric incidence relative to the fuselage (washout). */
    incidence: number;
    flapped: boolean;
    aileron: boolean;
}

export const WING_STRIPS: WingStrip[] = [
    { span: 0.7, area: 2.23, incidence: 0.9 * DEGREES, flapped: true, aileron: false },
    { span: 2.05, area: 2.1, incidence: 0.4 * DEGREES, flapped: true, aileron: false },
    { span: 3.4, area: 2.045, incidence: -1.0 * DEGREES, flapped: false, aileron: true },
    { span: 4.8, area: 1.71, incidence: -2.1 * DEGREES, flapped: false, aileron: true },
];

export const WING = {
    liftSlope: 4.6,
    liftAtZero: 0.31,
    profileDrag: 0.01,
    inducedFactor: 0.0577,
    rollRateFactor: 0.6,
    dihedralEffect: 0.062,
    stallAngle: 17.6 * DEGREES,
    negativeStallAngle: -14 * DEGREES,
    stallSharpness: 0.014,
    stallHysteresis: 1.5 * DEGREES,
    momentAtZero: -0.045,
    separatedMoment: 0.7,
    aileronEffectiveness: 0.25,
    aileronTravel: 17.5 * DEGREES,
    adverseYaw: 0.012,
    /** Cancels propeller torque in cruise, like the rigging of the real airframe. */
    riggingRoll: 0.0003,
};

/** Indexed by flap angle / 10. Lift increments apply to the flapped strips only. */
export const FLAP_TABLE = {
    lift: [0, 0.36, 0.61, 0.82],
    stallShift: [0, -0.6 * DEGREES, -1.4 * DEGREES, -2.2 * DEGREES],
    drag: [0, 0.008, 0.022, 0.045],
    moment: [0, -0.02, -0.04, -0.055],
};

export const TAIL = {
    area: 3.35,
    arm: 4.7,
    height: -0.05,
    liftSlope: 3.6,
    incidence: 0,
    downwash: 0.45,
    effectiveness: 0.5,
    elevatorUp: 28 * DEGREES,
    elevatorDown: 23 * DEGREES,
    trimTravel: 0.25,
    stallAngle: 20 * DEGREES,
    slipstreamFraction: 0.55,
};

export const FIN = {
    area: 1.73,
    arm: 4.9,
    height: -0.8,
    liftSlope: 2.7,
    effectiveness: 0.5,
    rudderTravel: 17 * DEGREES,
    stallAngle: 22 * DEGREES,
    slipstreamFraction: 0.45,
    /** Fin offset that offsets the slipstream swirl in cruise. */
    offset: 0.15 * DEGREES,
};

export const FUSELAGE = {
    parasiteDragArea: 0.0215 * 16.17,
    sideForceSlope: -0.2,
    yawMomentSlope: -0.064,
    yawDamping: -0.03,
    pitchMomentSlope: 0.25,
    crossflowArea: 5,
};

export const PROPELLER = {
    diameter: 1.93,
    inertia: 1.7,
    /** Thrust line below the CG. */
    height: 0.1,
    pFactor: 0.14,
    swirl: 0.22,
    swirlRecovery: 0.7,
};

export const SPIN = {
    rate: 2,
    rudderBias: 6,
    yawMoment: 0.06,
    rollMoment: 0.025,
};
