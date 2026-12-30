/** The chosen destination of a flight: planning, automatic flying and what the pilot is told. */
import type { Autoflight } from "../autoflight/autoflight";
import type {
    AircraftSpec,
    AircraftState,
    ControlInputs,
    NavigationState,
    TerrainSampler,
    WeatherSettings,
    Airport,
} from "../core/types";
import { runwayCoordinates, type RunwayTarget } from "../game/runway";
import { AIRPORTS } from "../world/layout";
import { Crew } from "./crew";
import { afterTakeoff, landingRunways, secondsFor } from "./estimate";
import { wrapDegrees, type GroundPoint } from "./geometry";
import { FOOT, interceptDistance } from "./performance";
import { CEILING, RoutePlanner, type Destination, type Route } from "./planner";
import { landingRefusal } from "./suitability";
import { RouteTracker } from "./tracker";

/** Metres beside the path at which a new route is worked out. */
const OFF_TRACK = 2500;
const METRES_PER_NAUTICAL_MILE = 1852;

export type RouteStage =
    /** Nobody flies the route: on the ground, or the pilot has the controls. */
    "waiting" | "climb" | "cruise" | "descent" | "approach" | "circling" | "rollout";

export interface RouteEvents {
    /** The destination runway changed: navigation, coach and score follow it. */
    targetChanged(target: RunwayTarget): void;
    notice(text: string): void;
    /** Parked on the destination runway. */
    arrived(): void;
    /** The runway can only be left in the other direction. */
    turnAround(departure: RunwayTarget): void;
}

export class RouteFlight {
    destination: { airport: Airport } | { place: GroundPoint } | null = null;
    tracker: RouteTracker | null = null;
    /** Why there is no route to the destination. */
    problem = "";
    stage: RouteStage = "waiting";
    /** The autopilot follows the route, not the targets selected by hand. */
    following = false;
    private readonly crew: Crew;
    private nextPlan = 0;
    private aroundAgain = false;
    private losingHeight = false;
    /** Mountains all around: straight ahead and up until there is a safe way. */
    private climbingOut = false;

    constructor(
        private readonly spec: AircraftSpec,
        private readonly autoflight: Autoflight,
        private readonly terrain: Pick<TerrainSampler, "heightAt">,
        private readonly weather: WeatherSettings,
        private readonly events: RouteEvents
    ) {
        this.crew = new Crew(spec);
    }

    get route(): Route | null {
        return this.tracker?.route ?? null;
    }

    get name(): string {
        if (!this.destination) return "";
        return "airport" in this.destination ? this.destination.airport.name : "选定的地点";
    }

    /** Sets a new destination in the air or on the ground; returns the reason when refused. */
    setAirport(airport: Airport, state: AircraftState): string | null {
        if (this.spec.engineKind === "none") return "滑翔机没有动力，不能设目的地";
        const refusal = landingRefusal(this.spec, airport);
        if (refusal) return refusal;
        return this.set({ airport }, state);
    }

    setPoint(place: GroundPoint, state: AircraftState): string | null {
        if (this.spec.engineKind === "none") return "滑翔机没有动力，不能设目的地";
        return this.set({ place }, state);
    }

    private set(destination: NonNullable<typeof this.destination>, state: AircraftState) {
        if (this.stage === "rollout" || (this.following && this.autoflight.landing)) {
            return "正在落地，停稳后再选新的目的地";
        }
        this.destination = destination;
        this.leaveOneWayRunway(state);
        this.autoflight.leaveApproach();
        this.plan(state);
        if (this.autoflight.state.autopilot) this.follow(state);
        return null;
    }

    /** Mountains behind the runway: whoever landed there has to take off the way they came. */
    private leaveOneWayRunway(state: AircraftState): void {
        if (!state.onGround || state.groundSpeed > 2) return;
        for (const airport of AIRPORTS) {
            if (airport.landingEnd === undefined) continue;
            const end = airport.ends[airport.landingEnd];
            const { along, cross } = runwayCoordinates(end, state.position);
            const beside = Math.abs(cross) > airport.runwayWidth;
            if (beside || along < 0 || along > airport.runwayLength) continue;
            if (Math.abs(wrapDegrees(end.heading - state.heading)) > 90) return;
            const departure = airport.ends[airport.landingEnd === 0 ? 1 : 0];
            this.events.turnAround({ airport, end: departure });
        }
    }

    /** Forgets the destination; an engaged autopilot keeps its heading and altitude. */
    clear(state: AircraftState): void {
        const { following } = this;
        this.destination = null;
        this.tracker = null;
        this.problem = "";
        this.release();
        if (following && this.stage !== "rollout") this.autoflight.holdPresent(state);
    }

    /** The pilot takes over the targets; the route stays on the map. */
    release(): void {
        this.following = this.climbingOut = false;
        this.stage = "waiting";
    }

    /** Called when the autopilot has been engaged. */
    follow(state: AircraftState): void {
        if (!this.destination || state.onGround) return;
        this.plan(state);
        this.climbingOut = !this.tracker;
        if (this.climbingOut) {
            this.events.notice("四周的山比飞机高：先直着爬高，再转向目的地");
            this.autoflight.holdPresent(state);
        }
        this.following = true;
        this.aroundAgain = false;
        this.stage = "climb";
    }

    /** After a go-around the aircraft flies the approach again. */
    goAround(): void {
        if (this.following) this.aroundAgain = true;
    }

    private plan(state: AircraftState): void {
        const { destination, spec } = this;
        if (!destination) return;
        const goal: Destination =
            "airport" in destination
                ? { kind: "runway", options: landingRunways(destination.airport, this.weather) }
                : { kind: "point", place: destination.place };
        const place = { east: state.position.x, south: state.position.z };
        // On the ground the route starts after the take-off in the present direction.
        const begin = state.onGround
            ? afterTakeoff(place, state.heading, state.position.y)
            : { start: { ...place, heading: state.track }, altitude: state.position.y };
        const speed = Math.max(state.indicatedAirspeed, spec.speeds.initialClimb);
        const request = { spec, terrain: this.terrain, destination: goal, speed };
        const planner = new RoutePlanner({ ...request, ...begin });
        const route = planner.plan();
        this.nextPlan = state.time + 5;
        this.tracker = route && new RouteTracker(route, spec);
        this.losingHeight = !!route?.tooHigh;
        this.problem = route ? "" : "四周的山比飞机高：先手动爬高，再接通自动驾驶";
        if (route?.target) this.events.targetChanged(route.target);
        this.tracker?.update(state);
    }

    /** Call once per frame before the autopilot, with the levers the pilot holds. */
    update(
        levers: ControlInputs,
        state: AircraftState,
        navigation: NavigationState,
        delta: number
    ): void {
        const automatic = this.autoflight.state;
        if (this.stage === "rollout") {
            this.rollOut(levers, state);
            return;
        }
        if (this.climbingOut) this.climbOut(levers, state, delta);
        const { tracker } = this;
        if (!this.destination || !tracker) return;
        if (this.following && state.onGround && this.stage === "approach") {
            this.stage = "rollout";
            this.crew.touchdown = state.time;
            return;
        }
        if (this.following && !automatic.autopilot) this.release();
        tracker.update(state);
        const settled = this.stage === "approach" || tracker.circling;
        const lost = tracker.offset > OFF_TRACK && !settled;
        if (lost && !state.onGround && state.time > this.nextPlan) this.plan(state);
        if (!this.following) return;
        if (this.autoflight.goingAround) {
            this.stage = "climb";
            this.crew.goAround(levers, state, delta);
            return;
        }
        if (this.aroundAgain) {
            this.aroundAgain = false;
            this.plan(state);
            return;
        }
        this.fly(this.tracker ?? tracker, levers, state, navigation, delta);
    }

    private climbOut(levers: ControlInputs, state: AircraftState, delta: number): void {
        const automatic = this.autoflight.state;
        if (!automatic.autopilot || state.onGround) {
            this.release();
            return;
        }
        if (state.time > this.nextPlan) this.plan(state);
        if (this.tracker) {
            this.climbingOut = false;
            return;
        }
        automatic.targetAltitude = Math.round(CEILING / FOOT / 100) * 100;
        const height = state.heightAboveGround;
        // The pattern speed climbs steeper than the cruise speed.
        const turnSpeed = this.spec.speeds.pattern;
        const progress = { height, toEntry: Infinity, toThreshold: null, turnSpeed };
        this.crew.fly(levers, state, automatic, { ...progress, holding: false }, delta);
    }

    private fly(
        tracker: RouteTracker,
        levers: ControlInputs,
        state: AircraftState,
        navigation: NavigationState,
        delta: number
    ): void {
        const automatic = this.autoflight.state;
        const { route } = tracker;
        const captured = automatic.lateralMode === "localizer";
        const ground = route.target?.airport.elevation ?? this.terrainBelow(state);
        this.crew.fly(
            levers,
            state,
            automatic,
            {
                height: Math.min(state.heightAboveGround, state.position.y - ground),
                toEntry: tracker.toEntry,
                toThreshold: captured ? navigation.distance * METRES_PER_NAUTICAL_MILE : null,
                turnSpeed: tracker.flown < route.turned ? route.turnSpeed : Infinity,
                holding: !route.target,
            },
            delta
        );
        if (captured) {
            this.stage = "approach";
            return;
        }
        if (this.losingHeight) {
            this.spiral(tracker, state);
            return;
        }
        automatic.targetHeading = wrapHeading(tracker.heading(state));
        const lead = state.groundSpeed * 0.5144 * 9;
        automatic.targetAltitude = Math.round(tracker.altitude(lead) / FOOT / 10) * 10;
        this.stage = this.stageOf(tracker, state);
        if (route.target) this.armApproach(route.target, state, navigation);
    }

    private terrainBelow(state: AircraftState): number {
        return this.terrain.heightAt(state.position.x, state.position.z);
    }

    private stageOf(tracker: RouteTracker, state: AircraftState): RouteStage {
        if (tracker.circling) return "circling";
        if (tracker.descending) return "descent";
        return tracker.route.cruise - state.position.y > 60 ? "climb" : "cruise";
    }

    /** Descends in a circle where the aircraft is, until the way is long enough. */
    private spiral(tracker: RouteTracker, state: AircraftState): void {
        const automatic = this.autoflight.state;
        const { entryAltitude } = tracker.route;
        automatic.targetHeading = wrapHeading(state.heading + 30);
        automatic.targetAltitude = Math.round(entryAltitude / FOOT);
        automatic.targetSpeed = this.spec.speeds.pattern;
        this.stage = "descent";
        if (state.time > this.nextPlan) this.plan(state);
    }

    private armApproach(
        { end }: RunwayTarget,
        state: AircraftState,
        navigation: NavigationState
    ): void {
        const automatic = this.autoflight.state;
        if (automatic.approachArmed || !navigation.localizerValid) return;
        const turn = Math.abs(wrapDegrees(end.heading - state.track));
        const { along } = runwayCoordinates(end, state.position);
        const near = this.tracker!.toEntry < 400 && along < 0;
        if (near && turn < 75) this.autoflight.command({ kind: "armApproach" }, state);
    }

    private rollOut(levers: ControlInputs, state: AircraftState): void {
        const target = this.route?.target;
        const { along, cross } = target
            ? runwayCoordinates(target.end, state.position)
            : { along: 0, cross: 0 };
        const left = target ? target.airport.runwayLength - along : 1000;
        // The autopilot lets go at walking pace while the wind still pushes on the tail.
        if (target && !this.autoflight.state.autopilot) {
            const turn = wrapDegrees(target.end.heading - state.heading);
            const rudder = turn * 0.1 - cross * 0.04 + state.angularVelocity.y * 3;
            levers.rudder = Math.max(-1, Math.min(1, rudder));
        }
        if (!this.crew.rollOut(levers, state, left)) return;
        this.events.notice(`到达${this.name}，已停稳并拉上停机刹车`);
        this.events.arrived();
        this.destination = null;
        this.tracker = null;
        this.release();
    }

    /** Seconds until touchdown (or the chosen point) at the planned speeds. */
    get secondsLeft(): number {
        const { tracker, spec } = this;
        return tracker ? secondsFor(spec, tracker.left, tracker.toEntry) : 0;
    }

    get milesLeft(): number {
        return (this.tracker?.left ?? 0) / METRES_PER_NAUTICAL_MILE;
    }

    /** Metres between the glide slope intercept and the threshold, for the chart. */
    get finalLength(): number {
        return interceptDistance(this.spec);
    }
}

const wrapHeading = (heading: number): number => ((Math.round(heading) % 360) + 360) % 360;
