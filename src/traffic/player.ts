/** How the tower sees the player's aircraft from one runway. */
import type { AircraftState, RunwayEnd } from "../core/types";
import { headingDifference, KNOTS_PER_METRE_PER_SECOND, runwayCoordinates } from "../game/runway";
import type { FieldPlan } from "./field-plan";

/** Metres either side of the centreline that belong to the runway. */
export const RUNWAY_REACH = 42;
const KEPT_CLEAR = 60;

export interface PlayerView {
    /** On the runway or low above it. */
    onRunway: boolean;
    /** On the ground at the hold line, about to enter. */
    waiting: boolean;
    onGround: boolean;
    /** Seconds to the threshold when flying towards it, else null. */
    eta: number | null;
    /** Metres to the threshold on the final approach, else null. */
    final: number | null;
    speed: number;
    /** Metres from the middle of the airport. */
    range: number;
    height: number;
    climbing: boolean;
}

/** `etaHint`: seconds to the landing from the planned route, when it leads here. */
export function viewPlayer(
    plan: FieldPlan,
    end: RunwayEnd,
    state: AircraftState,
    etaHint: number | null = null
): PlayerView {
    const { airport, holdV } = plan;
    const { along, cross } = runwayCoordinates(end, state.position);
    const speed = state.groundSpeed / KNOTS_PER_METRE_PER_SECOND;
    const height = state.position.y - airport.elevation;
    const beside = Math.abs(cross);
    const above = along > -KEPT_CLEAR && along < airport.runwayLength + KEPT_CLEAR;
    const toEnd = Math.min(Math.abs(along), Math.abs(along - airport.runwayLength));
    const lined = Math.abs(headingDifference(state.track, end.heading)) < 40;
    const onFinal =
        !state.onGround &&
        lined &&
        along < 0 &&
        beside < 350 + 0.12 * -along &&
        height < 300 + 0.09 * -along;
    const eta = onFinal ? -along / Math.max(20, speed) : state.onGround ? null : etaHint;
    return {
        onRunway: above && beside < RUNWAY_REACH && (state.onGround || height < 45),
        waiting:
            state.onGround &&
            beside >= RUNWAY_REACH &&
            beside < holdV + 45 &&
            toEnd < 150 &&
            speed < 15,
        onGround: state.onGround,
        eta,
        final: onFinal ? -along : null,
        speed,
        range: Math.hypot(state.position.x - airport.center.x, state.position.z - airport.center.z),
        height,
        climbing: !state.onGround && state.verticalSpeed > 200,
    };
}
