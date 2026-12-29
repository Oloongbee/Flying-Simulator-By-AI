/** Watches a take-off after an engine failure and a go-around, and produces their cards. */
import type { AircraftSpec, AircraftState } from "../core/types";
import { isLight } from "./aircraft-profile";
import { decisionSpeed, type FailureRecord } from "./failures";
import { continuedCard, goAroundCard, rejectedCard, type Report } from "./reports";
import { FEET_PER_METRE, headingDifference, runwayCoordinates, type RunwayTarget } from "./runway";

export class TakeoffAssessment {
    private reaction: number | null = null;
    private throttleAtFailure: number | null = null;
    private highest = 0;
    private offset = 0;
    private headingError = 0;
    private lowest = Infinity;
    private airborne = false;
    private done = false;
    private readonly coordinates = { along: 0, cross: 0 };

    constructor(
        private readonly spec: AircraftSpec,
        private readonly departure: RunwayTarget
    ) {}

    update(state: AircraftState, throttle: number, record: FailureRecord): Report | null {
        if (this.done) return null;
        const { end, airport } = this.departure;
        const { along, cross } = runwayCoordinates(end, state.position, this.coordinates);
        const speed = state.indicatedAirspeed;
        this.highest = Math.max(this.highest, speed);
        this.offset = Math.max(this.offset, Math.abs(cross));
        this.throttleAtFailure ??= throttle;
        // The lever takes seconds to travel by key; what counts is when the pilot starts moving it.
        if (this.reaction === null && throttle < this.throttleAtFailure - 0.1) {
            this.reaction = state.time - record.time;
        }
        if (state.heightAboveGround > 10) this.airborne = true;
        if (this.airborne) {
            const error = Math.abs(headingDifference(end.heading, state.heading));
            this.headingError = Math.max(this.headingError, error);
            this.lowest = Math.min(this.lowest, speed);
        }
        if (!this.airborne && state.onGround && state.groundSpeed < 2) {
            this.done = true;
            return rejectedCard({
                failureSpeed: record.speed,
                decisionSpeed: isLight(this.spec) ? null : decisionSpeed(this.spec),
                reaction: this.reaction,
                highestSpeed: this.highest,
                offset: this.offset,
                remaining: airport.runwayLength - along,
                correct: record.reject,
            });
        }
        const height = (state.position.y - airport.elevation) * FEET_PER_METRE;
        // The single-engine Cessna only glides: it gets the landing card instead.
        const multiEngine = this.spec.engineCount > 1;
        if (multiEngine && this.airborne && height >= 1000) {
            this.done = true;
            return continuedCard({
                headingError: this.headingError,
                offset: this.offset,
                lowestSpeed: this.lowest,
                targetSpeed: this.spec.speeds.initialClimb,
                correct: !record.reject,
            });
        }
        return null;
    }
}

interface Climb {
    time: number;
    height: number;
    lowestHeight: number;
    lowestSpeed: number;
    inSight: boolean | null;
}

export class GoAroundAssessment {
    private climb: Climb | null = null;

    constructor(private readonly spec: AircraftSpec) {}

    get active(): boolean {
        return this.climb !== null;
    }

    start(state: AircraftState, elevation: number, inSight: boolean | null): void {
        if (this.climb) return;
        const height = (state.position.y - elevation) * FEET_PER_METRE;
        this.climb = {
            time: state.time,
            height,
            lowestHeight: height,
            lowestSpeed: state.indicatedAirspeed,
            inSight,
        };
    }

    update(state: AircraftState, elevation: number): Report | null {
        const climb = this.climb;
        if (!climb) return null;
        const height = (state.position.y - elevation) * FEET_PER_METRE;
        climb.lowestHeight = Math.min(climb.lowestHeight, height);
        climb.lowestSpeed = Math.min(climb.lowestSpeed, state.indicatedAirspeed);
        // Landing after all cancels the go-around.
        if (state.onGround && state.time - climb.time > 8) this.climb = null;
        const safe = height >= 800 && state.verticalSpeed > 200 && state.time - climb.time > 5;
        if (!this.climb || !(height >= 1000 || safe)) return null;
        this.climb = null;
        return goAroundCard({
            lowestHeight: climb.lowestHeight,
            heightLost: climb.height - climb.lowestHeight,
            inSight: climb.inSight,
            lowestSpeed: climb.lowestSpeed,
            approachSpeed: this.spec.speeds.final,
        });
    }
}
