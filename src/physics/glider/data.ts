/** ASK 21 constants. Aerodynamic axes: forward / right / down, metres from the CG. */
export const GLIDER = {
    wingArea: 17.95,
    span: 17,
    chord: 1.06,
    inertiaPitch: 900,
    inertiaYaw: 2700,
    inertiaRoll: 2100,
    inertiaMass: 540,
    positiveLoad: 6.5,
    negativeLoad: -4,
};

/** Right half of the wing: station, area, built-in twist and aileron share. */
export const STRIPS = [
    { y: 1.15, area: 3.0, twist: 0.008, aileron: 0 },
    { y: 3.3, area: 2.75, twist: 0.002, aileron: 0 },
    { y: 5.4, area: 2.05, twist: -0.01, aileron: 1 },
    { y: 7.45, area: 1.175, twist: -0.022, aileron: 1 },
];

export const AERO = {
    /** Effective angle at zero body angle of attack, radians. */
    incidence: 0.061,
    liftSlope: 5.7,
    /** The straight lift curve ends here and rounds off to the stall. */
    stallKnee: 0.23,
    stallPeak: 0.295,
    dihedral: 0.07,
    cd0: 0.0124,
    induced: 0.0172,
    /** Extra drag above this lift coefficient flattens the polar at low speed. */
    highLift: 0.9,
    highLiftDrag: 0.03,
    brakeDrag: 0.077,
    brakeLiftLoss: 0.2,
    aileronLift: 0.4,
    pitchZero: 0.04,
    pitchStability: -0.9,
    pitchDamping: -16,
    elevatorPower: 0.22,
    trimPower: 0.08,
    sideForce: -0.55,
    rudderSideForce: 0.12,
    weathercock: 0.065,
    yawDamping: -0.06,
    rudderPower: 0.05,
    adverseYaw: -0.006,
};
