/** Other aircraft and the tower at the airport the player is at or flies to. */
import type { Airport, AircraftState, RunwayEnd, TerrainSampler } from "../core/types";
import type { Message } from "../game/messages";
import { seededRandom } from "../game/random";
import { endIntoWind } from "../game/runway";
import type { Session } from "../game/session";
import { collide } from "./collision";
import { FIELD_PLANS } from "./field-plan";
import { FieldTraffic } from "./field-traffic";
import type { Mover } from "./mover";
import { Tower } from "./tower";

/** Metres at which the traffic of the destination appears, and that of any other airport. */
const APPEAR = 17000;
const PASSING = 8000;
/** Metres from an airport at which another may take over. */
const LEAVE = 9000;

const rangeTo = ({ center }: Airport, { position }: AircraftState) =>
    Math.hypot(position.x - center.x, position.z - center.z);

export class Traffic {
    field: FieldTraffic | null = null;
    private tower: Tower | null = null;
    private check = 0;

    constructor(
        private readonly session: Session,
        private readonly sampler: TerrainSampler,
        private readonly send: (message: Message) => void
    ) {
        this.choose();
    }

    get movers(): readonly Mover[] {
        return this.field?.movers ?? [];
    }

    private choose(): void {
        const { session, field } = this;
        const { state, setup } = session;
        const target = setup.target.airport;
        const ranges = FIELD_PLANS.map((plan) => ({ plan, range: rangeTo(plan.airport, state) }));
        ranges.sort((a, b) => a.range - b.range);
        let next = ranges[0];
        // In the air the destination counts more than what is closest.
        const ahead = ranges.find(({ plan }) => plan.airport === target);
        if (!state.onGround && ahead && ahead.range < APPEAR) next = ahead;
        const present = field && rangeTo(field.plan.airport, state);
        if (present !== null && (next.plan === field?.plan || present < LEAVE)) return;
        if (next.range > (next === ahead ? APPEAR : PASSING)) {
            if (present !== null && present > APPEAR) this.field = this.tower = null;
            return;
        }
        const random = seededRandom(setup.seed + next.plan.airport.center.x);
        const { heightAt } = this.sampler;
        const end = this.runwayAt(next.plan.airport);
        this.field = new FieldTraffic(next.plan, end, heightAt, random, state);
        this.tower = new Tower(this.field, session.spec, setup.weather, this.send);
    }

    private runwayAt(airport: Airport): RunwayEnd {
        const { target, departure, weather } = this.session.setup;
        if (target.airport === airport) return target.end;
        if (departure.airport === airport) return departure.end;
        const { landingEnd } = airport;
        if (landingEnd !== undefined) return airport.ends[landingEnd];
        return endIntoWind(airport, weather.windDirection, weather.windSpeed);
    }

    /** Once per step of the flight; `delta` in seconds. */
    tick(delta: number): void {
        const { session } = this;
        const { state, route, setup } = session;
        this.check -= delta;
        if (this.check <= 0) {
            this.check = 1;
            this.choose();
        }
        const { field, tower } = this;
        if (!field || !tower || state.crashed) return;
        const leads = route.following && setup.target.airport === field.plan.airport;
        const hint = leads && route.route?.target ? route.secondsLeft : null;
        field.update(state, delta, hint);
        tower.update(state, delta);
        for (const mover of field.movers) {
            if (collide(state, session.spec, mover.state, mover.spec)) state.crashed = "collision";
        }
    }
}
