/** Collects what the coach looks at from a running session. */
import type { CoachInput } from "./coach";
import { FEET_PER_METRE, patternSide, runwayCoordinates } from "./runway";
import type { Session } from "./session";

export interface CoachScratch extends CoachInput {
    departed: boolean;
    coordinates: { along: number; cross: number };
}

export function createCoachInput(): CoachScratch {
    return { departed: false, coordinates: { along: 0, cross: 0 } } as CoachScratch;
}

export function readCoachInput(input: CoachScratch, session: Session): CoachInput {
    const { state, controls, setup, navigation } = session;
    const automatic = session.autoflight.state;
    input.departed ||= state.heightAboveGround > 150;
    const runway = input.departed ? setup.target : setup.departure;
    const { airport, end } = runway;
    const { along, cross } = runwayCoordinates(end, state.position, input.coordinates);
    return Object.assign(input, {
        indicatedAirspeed: state.indicatedAirspeed,
        heightFeet: state.heightAboveGround * FEET_PER_METRE,
        fieldHeightFeet: (state.position.y - airport.elevation) * FEET_PER_METRE,
        verticalSpeed: state.verticalSpeed,
        bank: state.bank,
        pitch: state.pitch,
        mach: state.mach,
        heading: state.heading,
        onGround: state.onGround,
        // False only with every engine stopped; one failed engine is the emergency view's matter.
        engineRunning: state.engines.some((engine) => engine.running),
        emergency: session.incident.view(state),
        glider: session.glider?.view(state),
        revolutionsPerMinute: state.engine.revolutionsPerMinute,
        stallWarning: state.stallWarning,
        fuelTotal: state.fuelLeft + state.fuelRight,
        flapAngle: state.flapAngle,
        flapLever: controls.flapLever,
        throttle: controls.throttle,
        mixture: controls.mixture,
        parkingBrake: controls.parkingBrake,
        battery: controls.switches.battery,
        electricsOn: controls.switches.alternator && controls.switches.avionics,
        gearDown: controls.gearDown,
        spoilersArmed: controls.spoilersArmed,
        speedBrake: controls.speedBrake,
        reverseThrust: controls.reverseThrust,
        autopilot: automatic.autopilot,
        approachArmed: automatic.approachArmed || automatic.lateralMode === "localizer",
        targetSpeed: automatic.targetSpeed,
        groundSpeed: state.groundSpeed,
        along,
        cross,
        runwayHeading: end.heading,
        runwayLength: airport.runwayLength,
        runwayWidth: airport.runwayWidth,
        patternSide: patternSide(runway),
        distance: navigation.distance,
        bearing: navigation.bearing,
    });
}
