/** Runs the other aircraft of one airport: who taxies, enters the runway, lands, waits. */
import type { AircraftId, AircraftState, RunwayEnd } from "../core/types";
import { AIRCRAFT_SPECS } from "../core/aircraft-specs";
import type { FieldPlan, Stand } from "./field-plan";
import { Mover } from "./mover";
import { viewPlayer, type PlayerView } from "./player";
import { calmSide } from "./side";

/** Seconds. An arrival has to be this far away before anybody enters the runway. */
const ENTER_GAP = 85;
/** The same for the player, who should find somebody waiting beside the runway. */
const ENTER_BEFORE_PLAYER = 240;
const AFTER_TAKEOFF = 45;
const BETWEEN_ARRIVALS = 130;
const BETWEEN_TAXIS = 75;
const AT_STAND = 50;
/** Seconds from the beginning of an approach to its touchdown, roughly. */
const APPROACH_TIME = 200;
/** An arrival in front of the player needs this much time to land and clear the runway. */
const AHEAD_OF_PLAYER = 85;
/** Metres before the touchdown where a landing is decided. */
const DECIDE = 1300;

export type TrafficEvent = "takeoff" | "land" | "goAround";

export interface TrafficReport {
    kind: TrafficEvent;
    mover: Mover;
}

const NAMES: Partial<Record<AircraftId, string>> = {
    a320: "青屿",
    b747: "沧海",
    a380: "云鲸",
    kingair350: "通航",
    c172: "训练",
};

export class FieldTraffic {
    readonly movers: Mover[] = [];
    readonly side: 1 | -1;
    /** The tower keeps the runway for the player. */
    reserved = false;
    player: PlayerView;
    /** Told once each time another aircraft gets a clearance. */
    onReport: ((report: TrafficReport) => void) | null = null;
    private arriving = false;
    private sinceTakeoff = Infinity;
    private sinceArrival = 60;
    private sinceTaxi = 30;
    private turns = 0;

    constructor(
        readonly plan: FieldPlan,
        readonly end: RunwayEnd,
        private readonly heightAt: (east: number, south: number) => number,
        private readonly random: () => number,
        state: AircraftState
    ) {
        this.side = calmSide(plan.airport, end, heightAt);
        this.player = viewPlayer(plan, end, state);
        this.populate(state.onGround);
    }

    /** The scene as the player finds it. */
    private populate(grounded: boolean): void {
        const [first, second, third] = this.plan.stands;
        if (!first) return;
        if (!second) {
            const mover = this.create(first);
            if (!grounded) mover.beginOut();
            return;
        }
        this.create(first).beginOut();
        const other = this.create(second);
        if (grounded) other.beginOut(6500);
        else other.beginVacated();
        this.create(third);
    }

    private create(stand: Stand): Mover {
        const { plan, end, side, heightAt } = this;
        const type = stand.types[this.turns++ % stand.types.length];
        const number = 11 + Math.floor(this.random() * 88);
        const callsign = `${NAMES[type]} ${AIRCRAFT_SPECS[type].engineCount > 1 ? number * 31 : number}`;
        const mover = new Mover({ plan, stand, end, type, callsign, side, heightAt });
        this.movers.push(mover);
        return mover;
    }

    /** True when nobody is on the runway, apart from `self`. */
    free(self?: Mover): boolean {
        return !this.player.onRunway && !this.movers.some((each) => each !== self && each.onRunway);
    }

    /** Seconds until the next of the other aircraft lands. */
    get nextLanding(): number {
        return Math.min(Infinity, ...this.movers.filter((m) => m.inbound).map((m) => m.eta));
    }

    /** The next aircraft in front of somebody `distance` metres from the threshold. */
    ahead(distance: number): Mover | null {
        const before = this.movers.filter((m) => m.inbound && m.toTouchdown < distance);
        return before.sort((a, b) => b.toTouchdown - a.toTouchdown)[0] ?? null;
    }

    /** The runway can be given to the player for a take-off. */
    get openForPlayer(): boolean {
        const others = this.movers.some((each) => each.onRunway);
        return !others && this.nextLanding > ENTER_GAP && this.sinceTakeoff > 25;
    }

    update(state: AircraftState, delta: number, etaHint: number | null = null): void {
        this.player = viewPlayer(this.plan, this.end, state, etaHint);
        this.sinceTakeoff += delta;
        this.sinceArrival += delta;
        this.sinceTaxi += delta;
        for (const mover of this.movers) {
            mover.blocked = this.obstructed(mover, state);
            const rolling = mover.onRunway;
            mover.update(delta);
            if (rolling && !mover.onRunway && mover.leg === "out") this.sinceTakeoff = 0;
            if (mover.inbound) this.watchApproach(mover);
        }
        for (let i = this.movers.length - 1; i >= 0; i--) {
            if (this.movers[i].leg === "gone") this.movers.splice(i, 1);
        }
        this.enterRunway();
        this.leaveStand();
        this.sendArrival();
    }

    private watchApproach(mover: Mover): void {
        const { player } = this;
        const left = mover.toTouchdown;
        // The player goes first, unless the other one is well ahead.
        const crowded =
            player.eta !== null &&
            mover.eta > player.eta - AHEAD_OF_PLAYER &&
            mover.eta < player.eta + 60;
        if (crowded || (left < DECIDE && !mover.cleared && !this.free(mover))) {
            mover.goAround();
            this.onReport?.({ kind: "goAround", mover });
        } else if (left < DECIDE * 3 && !mover.cleared && this.free(mover) && !this.reserved) {
            mover.cleared = true;
            this.onReport?.({ kind: "land", mover });
        } else if (mover.cleared && left > 250 && !this.free(mover)) {
            mover.goAround();
            this.onReport?.({ kind: "goAround", mover });
        }
    }

    private enterRunway(): void {
        const next = this.movers.find((mover) => mover.holding && mover.age > 4);
        if (!next || this.reserved || !this.free()) return;
        const { player } = this;
        if (player.waiting || this.sinceTakeoff < AFTER_TAKEOFF) return;
        if (this.nextLanding < ENTER_GAP) return;
        if (player.eta !== null && player.eta < ENTER_BEFORE_PLAYER) return;
        // Behind the player, who has just taken off.
        if (player.climbing && player.range < 4500 && player.height < 600) return;
        next.cleared = true;
        this.onReport?.({ kind: "takeoff", mover: next });
    }

    private leaveStand(): void {
        if (this.arriving || this.sinceTaxi < BETWEEN_TAXIS) return;
        const parked = this.movers.filter((mover) => mover.leg === "parked");
        if (parked.length === 0) {
            this.arriving = true;
            return;
        }
        // Taxiways are used in one direction at a time.
        if (this.movers.some((mover) => mover.leg === "in")) return;
        if (this.movers.filter((mover) => mover.leaving || mover.holding).length > 1) return;
        // Whoever is closest to the start goes first, so that nobody has to give way.
        const { plan, end } = this;
        const start = plan.ends[end === plan.airport.ends[0] ? 0 : 1];
        const way = ({ setup }: Mover) => Math.abs(setup.stand.into[0][0] - start);
        const next = parked.sort((a, b) => way(a) - way(b))[0];
        if (next.age < AT_STAND) return;
        next.depart();
        this.sinceTaxi = 0;
    }

    private sendArrival(): void {
        if (!this.arriving || this.sinceArrival < BETWEEN_ARRIVALS) return;
        const taken = new Set(
            this.movers
                .filter(({ leg }) => leg === "parked" || leg === "in" || leg === "push")
                .map((mover) => mover.setup.stand)
        );
        const stand = this.plan.stands.find((each) => !taken.has(each));
        if (!stand) {
            this.arriving = false;
            return;
        }
        if (this.movers.some((mover) => mover.leaving)) return;
        const { eta } = this.player;
        if (eta !== null && eta < APPROACH_TIME + AHEAD_OF_PLAYER + 40) return;
        this.create(stand).beginIn();
        this.sinceArrival = 0;
    }

    /** Somebody is close in front on the ground. */
    private obstructed(mover: Mover, player: AircraftState): boolean {
        const { state, leg } = mover;
        if (!state.onGround || leg === "parked" || mover.onRunway) return false;
        const back = leg === "push" ? -1 : 1;
        const radians = (state.heading * Math.PI) / 180;
        const [east, south] = [Math.sin(radians) * back, -Math.cos(radians) * back];
        const near = (other: AircraftState, length: number) => {
            if (!other.onGround) return false;
            const dx = other.position.x - state.position.x;
            const dz = other.position.z - state.position.z;
            const range = Math.hypot(dx, dz);
            const room = (mover.spec.length + length) / 2 + 22;
            return range < room + mover.speed * 4 && dx * east + dz * south > range * 0.8;
        };
        if (near(player, mover.spec.length)) return true;
        return this.movers.some(
            (each) => each !== mover && each.leg !== "parked" && near(each.state, each.spec.length)
        );
    }
}
