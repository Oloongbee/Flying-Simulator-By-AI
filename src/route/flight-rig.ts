/** Flies whole routes over the real island without a page, for the tests. */
import { expect } from "vitest";
import type { AircraftId, World } from "../core/types";
import { createDefaultControls } from "../physics/flight-model";
import { runwayCoordinates } from "../game/runway";
import { buildScenario, type ScenarioId, type ScenarioOptions } from "../game/scenarios";
import { OPTIONS, takeoffPilot } from "../game/scripted-flight";
import { Session } from "../game/session";
import { AIRCRAFT_SPECS } from "../core/aircraft-specs";
import { AIRPORTS } from "../world/layout";
import { createTerrainData } from "../world/terrain-data";
import type { RouteStage } from "./route-flight";
import { landingRefusal } from "./suitability";

const FRAME = 1 / 60;
const NO_KEYS = { held: new Set<string>(), axis: () => 0 };
const terrain = createTerrainData();
const sampler = {
    heightAt: terrain.heightAt,
    surfaceAt: terrain.surfaceAt,
    obstacleAt: () => false,
};

export const world = { sampler, airports: AIRPORTS } as unknown as World;

export const airport = (id: string) => AIRPORTS.find((each) => each.id === id)!;

export class RouteRig {
    readonly session: Session;
    readonly notices: string[] = [];
    readonly warnings = new Set<string>();
    /** Metres; only counted while following the route before the approach. */
    lowest = Infinity;
    farthestOff = 0;
    touchdowns = 0;

    constructor(
        id: AircraftId,
        scenario: ScenarioId = "takeoff",
        options: Partial<ScenarioOptions> = {}
    ) {
        const setup = buildScenario(scenario, { ...OPTIONS, ...options, aircraft: id });
        this.session = new Session(world, setup, {
            onTouchdown: () => this.touchdowns++,
            onNotice: (text) => this.notices.push(text),
        });
    }

    get state() {
        return this.session.state;
    }

    get route() {
        return this.session.route;
    }

    /** Climbs to 200 ft by hand and hands over to the autopilot. */
    takeOff(): this {
        const { session, state } = this;
        const pilot = takeoffPilot(session);
        const end = state.time + 120;
        while (state.heightAboveGround < 60 && state.time < end && !state.crashed) {
            session.override = pilot(state.time);
            session.tick(FRAME, NO_KEYS, null);
        }
        const { throttle, flapLever } = session.controls;
        const flying = { ...createDefaultControls(), throttle, flapLever };
        const { switches: _switches, ...levers } = flying;
        Object.assign(session.pilot.controls, levers, { gearDown: false, parkingBrake: false });
        session.override = null;
        // The scripted pilot may hop on the runway.
        this.touchdowns = 0;
        session.toggleAutopilot();
        return this;
    }

    /** Runs until `done`, a crash or the time limit; returns whether `done` was reached. */
    run(seconds: number, done: () => boolean = () => false): boolean {
        const { session, state, route } = this;
        const end = state.time + seconds;
        const start = state.time + 60;
        while (state.time < end && !state.crashed) {
            session.tick(FRAME, NO_KEYS, null);
            const { warning } = session.coaching;
            if (warning) this.warnings.add(warning);
            const enRoute: RouteStage[] = ["climb", "cruise", "descent"];
            if (state.time > start && enRoute.includes(route.stage) && !state.onGround) {
                this.lowest = Math.min(this.lowest, state.heightAboveGround);
                this.farthestOff = Math.max(this.farthestOff, route.tracker?.offset ?? 0);
            }
            if (done()) return true;
        }
        return false;
    }

    /** Flies to the destination until the aircraft is parked on the runway. */
    arrive(seconds = 1500): boolean {
        return this.run(seconds, () => !this.route.destination && this.state.onGround);
    }
}

/** Stopped on the runway of the right airport after one landing. */
export function expectParked(rig: RouteRig, id: string): void {
    const { state, session } = rig;
    const { airport: field, end } = session.setup.target;
    const { along, cross } = runwayCoordinates(end, state.position);
    expect(field.id).toBe(id);
    expect(state.crashed).toBeNull();
    expect(rig.touchdowns).toBe(1);
    expect(along).toBeGreaterThan(0);
    expect(along).toBeLessThan(field.runwayLength - 100);
    expect(Math.abs(cross)).toBeLessThan(6);
    expect(session.controls.parkingBrake).toBe(true);
    expect(session.landingCard()?.grade).not.toBe("需要练习");
}

/** Every airport the given aircraft may use, as table rows for `it.each`. */
export const tripsOf = (...ids: AircraftId[]) =>
    ids.flatMap((id) =>
        AIRPORTS.filter((place) => !landingRefusal(AIRCRAFT_SPECS[id], place)).map(
            (place) => [id, place.id, place.name] as const
        )
    );

export function expectTrip(id: AircraftId, to: string): void {
    const rig = new RouteRig(id);
    expect(rig.route.setAirport(airport(to), rig.state)).toBeNull();
    rig.takeOff();
    expect(rig.route.following).toBe(true);
    const estimate = rig.route.secondsLeft;
    const begun = rig.state.time;
    expect(rig.arrive()).toBe(true);
    expectParked(rig, to);
    expect([...rig.warnings]).toEqual([]);
    expect(rig.lowest).toBeGreaterThan(250);
    expect(rig.farthestOff).toBeLessThan(400);
    // The estimate ends at the touchdown, the flight at a standstill.
    const flown = rig.state.time - begun;
    expect(Math.abs(flown - estimate - 25)).toBeLessThan(75);
}
