/** A session on flat ground with a scripted pilot, for the emergency tests. */
import type { AircraftId, ControlInputs, World } from "../core/types";
import { flatTerrain } from "../physics/test-pilot";
import type { Report } from "./reports";
import { headingDifference, runwayCoordinates } from "./runway";
import { buildScenario, type ScenarioId, type ScenarioOptions } from "./scenarios";
import { Session } from "./session";

const FRAME = 1 / 60;
const limit = (value: number, bound = 1) => Math.max(-bound, Math.min(bound, value));
const NO_KEYS = { held: new Set<string>(), axis: () => 0 };

export const OPTIONS: ScenarioOptions = {
    difficulty: "standard",
    timeOfDay: "noon",
    weather: { windDirection: 90, windSpeed: 0, gustSpeed: 0, turbulence: 0 },
};

export function startSession(
    id: ScenarioId,
    aircraft: AircraftId,
    overrides: Partial<ScenarioOptions> = {}
): Session {
    const setup = buildScenario(id, { ...OPTIONS, aircraft, ...overrides });
    const sampler = flatTerrain(setup.target.airport.elevation);
    return new Session({ sampler } as unknown as World, setup, { onTouchdown: () => {} });
}

export function fly(
    session: Session,
    seconds: number,
    pilot: (time: number) => Partial<ControlInputs> | null
): Report | null {
    for (let time = 0; time < seconds; time += FRAME) {
        session.override = pilot(time);
        session.tick(FRAME, NO_KEYS, null);
        const report = session.incident.takeReport();
        if (report) return report;
        if (session.state.crashed) return null;
    }
    return null;
}

/** Takes off and reacts to the failure after one second: stop, fly on or glide. */
export function takeoffPilot(session: Session): (time: number) => Partial<ControlInputs> {
    const { spec, state, setup, incident } = session;
    const { end } = setup.departure;
    let rotation = 0;
    return () => {
        const failure = incident.failure;
        const heading = headingDifference(state.heading, end.heading);
        const { cross } = runwayCoordinates(end, state.position);
        const yawRate = -state.angularVelocity.y;
        const controls: Partial<ControlInputs> = {
            throttle: 1,
            parkingBrake: false,
            brakeLeft: 0,
            brakeRight: 0,
            flapLever: spec.flaps.takeoff,
        };
        const rejected = failure?.reject && state.time - failure.time > 1;
        if (state.onGround) {
            controls.rudder = limit(heading * 0.15 - yawRate * 3 - cross * 0.02);
            controls.elevator = 0;
            controls.aileron = 0;
            if (rejected) {
                const reverse = spec.reverseThrust ? 1 : 0;
                Object.assign(controls, { throttle: 0, brakeLeft: 1, brakeRight: 1 });
                controls.reverseThrust = reverse;
            } else if (failure && !failure.onGround) {
                // Down again after the glide.
                Object.assign(controls, { throttle: 0, brakeLeft: 0.7, brakeRight: 0.7 });
            }
            if (rejected || state.indicatedAirspeed < spec.speeds.rotate) return controls;
        }
        const gliding = spec.engineKind === "piston" && failure !== null;
        const wanted = gliding ? spec.speeds.glide : spec.speeds.initialClimb;
        const excess = state.indicatedAirspeed - wanted;
        let pitch = limit(spec.attitudes.climb + 0.4 * excess, 15);
        if (gliding && state.heightAboveGround < 8) pitch = 6;
        rotation = Math.min(spec.attitudes.rotation, rotation + 3 * FRAME);
        if (state.onGround) pitch = rotation;
        const pitchRate = state.angularVelocity.x;
        controls.elevator = limit((pitch - state.pitch) * 0.1 - pitchRate * 2);
        const rollRate = -state.angularVelocity.z;
        const bank = limit(heading * 1.2 - cross * 0.04, 10);
        controls.aileron = limit((bank - state.bank) * 0.05 - rollRate * 1.2);
        if (!state.onGround) controls.rudder = limit(state.sideslip * 0.06 - yawRate);
        if (gliding) controls.throttle = 0;
        controls.gearDown = !spec.retractableGear || state.heightAboveGround < 10;
        return controls;
    };
}
