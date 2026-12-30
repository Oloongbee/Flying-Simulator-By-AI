/** Watches a flight for the company: time, fuel, who lands it and where it ends. */
import type { AircraftState } from "../core/types";
import { runwayCoordinates } from "../game/runway";
import type { Session } from "../game/session";
import { AIRPORTS } from "../world/layout";
import { airportById, JOB_KINDS, type Job } from "./jobs";
import type { Outcome } from "./settlement";

/** Knots at which the clock starts, and at which the flight is over. */
const MOVING = 3;
const STOPPED = 10;
/** Metres above the ground: who flies the last bit has made the landing. */
const LAST_BIT = 30;
/** Metres around a runway that still belong to the airport. */
const FIELD = 400;

export const clock = (seconds: number): string => {
    const whole = Math.max(0, Math.round(seconds));
    return `${Math.floor(whole / 60)}:${String(whole % 60).padStart(2, "0")}`;
};

function airportAt(state: AircraftState): string | null {
    const field = AIRPORTS.find(({ ends, runwayLength }) => {
        const { along, cross } = runwayCoordinates(ends[0], state.position);
        return Math.abs(cross) < FIELD && along > -FIELD && along < runwayLength + FIELD;
    });
    return field?.id ?? null;
}

export class AirlineFlight {
    /** Since the aircraft began to move. */
    seconds = 0;
    private automatic = false;
    private readonly fuel: number;

    constructor(
        readonly job: Job,
        private readonly session: Session
    ) {
        const { fuelLeft, fuelRight } = session.state;
        this.fuel = fuelLeft + fuelRight;
    }

    tick(delta: number): void {
        const { state, autoflight } = this.session;
        if (this.seconds > 0 || state.groundSpeed > MOVING) this.seconds += delta;
        if (state.onGround) return;
        if (state.heightAboveGround > LAST_BIT) this.automatic = false;
        else if (autoflight.state.autopilot) this.automatic = true;
    }

    /** Null while the flight goes on. */
    outcome(): Outcome | null {
        const { state, tracker, route, setup } = this.session;
        const landed = tracker.landed && state.onGround && state.groundSpeed < STOPPED;
        // The automatic braking ends at a standstill.
        if (!landed || route.stage === "rollout") return null;
        const report = tracker.report();
        const at = airportAt(state);
        if (!report || !at) return { kind: "cancelled", stranded: true };
        return {
            kind: "landed",
            at,
            seconds: this.seconds,
            gallons: Math.max(0, this.fuel - state.fuelLeft - state.fuelRight),
            grade: report.grade,
            sinkRate: report.sinkRate,
            automatic: this.automatic,
            realistic: setup.difficulty === "realistic",
        };
    }

    get label(): string {
        const { job } = this;
        const name = airportById(job.to).name;
        if (job.kind === "ferry") return `空飞去${name}　已飞 ${clock(this.seconds)}`;
        const times = `计划 ${clock(job.planned)}　已飞 ${clock(this.seconds)}`;
        return `${JOB_KINDS[job.kind].name}单，去${name}　${times}`;
    }
}
