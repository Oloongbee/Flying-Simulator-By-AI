/**
 * Where other aircraft taxi, hold and park. Local coordinates: u metres along the first runway
 * direction, v metres to its right, both from the middle of the runway.
 */
import type { AircraftId, Airport, RunwayEnd } from "../core/types";
import type { Corner } from "../route/geometry";
import { HOME_FIELD, NORTH_FIELD, VALLEY_FIELD } from "../world/scenery/airfield";
import { ISLAND_AIRPORTS } from "../world/layout";
import { CONNECTORS, HOLD_V, TAXI_V } from "../world/harbor/plan";

type Spot = [u: number, v: number, radius: number];

export interface Stand {
    /** Types that park here, taken in turn. */
    types: AircraftId[];
    /** From the parallel taxiway to the parked position. */
    into: Spot[];
    /** Backwards out of the stand first, seen from the parked aircraft; empty for a drive through. */
    push(direction: 1 | -1): Spot[];
    /** On to the taxiway. */
    out(direction: 1 | -1): Spot[];
}

export interface FieldPlan {
    airport: Airport;
    taxiV: number;
    holdV: number;
    /** Links used for take-off at either end, and the exit after landing. */
    ends: [number, number];
    exit: number;
    /** Radii of the turns on taxiways and between runway and link. */
    taxiRadius: number;
    runwayRadius: number;
    stands: Stand[];
}

/** One aircraft of every type for each stand of the busiest of these airports. */
export function typesAt(airports: readonly Airport[]): AircraftId[] {
    const most = new Map<AircraftId, number>();
    for (const { airport, stands } of FIELD_PLANS) {
        if (!airports.includes(airport)) continue;
        const here = stands.flatMap(({ types }) => types);
        for (const type of here) {
            const count = here.filter((other) => other === type).length;
            most.set(type, Math.max(most.get(type) ?? 0, count));
        }
    }
    return [...most].flatMap(([type, count]) => Array.from({ length: count }, () => type));
}

/** Parked nose in at the terminal of an island, pushed back onto the apron. */
function gate(u: number, v: number, ...types: AircraftId[]): Stand {
    const lane = v - 125;
    return {
        types,
        into: [[u, v, 0]],
        push: (direction) => [
            [u, v, 0],
            [u, lane, 45],
            [u - direction * 80, lane, 0],
        ],
        out: (direction) => [
            [u - direction * 80, lane, 0],
            [u + direction * 40, lane, 45],
            [u + direction * 40, TAXI_V, 45],
        ],
    };
}

const WIDE: Record<string, AircraftId> = { harbor: "b747", west: "a380", east: "b747" };

const islandPlan = (airport: Airport): FieldPlan => ({
    airport,
    taxiV: TAXI_V,
    holdV: HOLD_V,
    ends: [CONNECTORS[0], CONNECTORS[4]],
    exit: CONNECTORS[2],
    taxiRadius: 45,
    runwayRadius: 48,
    stands: [gate(-380, 505, "a320"), gate(-240, 505, "a320"), gate(-1060, 505, WIDE[airport.id])],
});

/** A loop on the apron of a smaller field: in along the taxiway side, parked on the way back. */
function loop(stub: number, taxi: number, lane: number, turn: number, back: number): Stand {
    const parked = turn - 50;
    const leave = stub + 38;
    return {
        types: ["kingair350", "c172"],
        into: [
            [stub, taxi, 11],
            [stub, lane, 10],
            [turn, lane, 10],
            [turn, back, 10],
            [parked, back, 0],
        ],
        push: () => [],
        out: () => [
            [parked, back, 0],
            [leave, back, 10],
            [leave, lane, 10],
            [stub, lane, 10],
            [stub, taxi, 11],
        ],
    };
}

const HOME_PLAN: FieldPlan = {
    airport: HOME_FIELD.airport,
    taxiV: HOME_FIELD.taxiOffset,
    holdV: 50,
    ends: [-786, 786],
    exit: 0,
    taxiRadius: 11,
    runwayRadius: 13,
    stands: [loop(-60, 100, 152, 62, 174)],
};

const NORTH_PLAN: FieldPlan = {
    airport: NORTH_FIELD.airport,
    taxiV: NORTH_FIELD.taxiOffset,
    holdV: 65,
    ends: [-1180, 1180],
    exit: 0,
    taxiRadius: 14,
    runwayRadius: 18,
    stands: [loop(-90, 130, 192, 60, 220)],
};

/** The strip in the valley has a tower but no other traffic: there is hardly room to taxi. */
const VALLEY_PLAN: FieldPlan = {
    airport: VALLEY_FIELD.airport,
    taxiV: -VALLEY_FIELD.taxiOffset,
    holdV: 45,
    ends: [-488, 488],
    exit: 488,
    taxiRadius: 8,
    runwayRadius: 10,
    stands: [],
};

export const FIELD_PLANS: FieldPlan[] = [
    HOME_PLAN,
    NORTH_PLAN,
    VALLEY_PLAN,
    ...ISLAND_AIRPORTS.map(islandPlan),
];

/** Turns local spots into places in the world. */
export function place({ airport }: FieldPlan, [u, v, radius]: Spot): Corner {
    const radians = (airport.ends[0].heading * Math.PI) / 180;
    const [east, south] = [Math.sin(radians), -Math.cos(radians)];
    const { x, z } = airport.center;
    return { east: x + u * east - v * south, south: z + u * south + v * east, radius };
}

export interface GroundRoutes {
    /** -1 when taking off towards larger u. */
    direction: 1 | -1;
    push: Corner[];
    /** From the stand to the runway centreline; the hold comes one before the last. */
    out: Corner[];
    /** From the runway centreline to the stand; the runway is left at the second corner. */
    into: Corner[];
}

/** Taxi routes between one stand and the runway used in the direction of `end`. */
export function groundRoutes(plan: FieldPlan, stand: Stand, end: RunwayEnd): GroundRoutes {
    const first = end === plan.airport.ends[0];
    const start = plan.ends[first ? 0 : 1];
    const direction = first ? -1 : 1;
    const { taxiV, holdV, taxiRadius, runwayRadius, exit } = plan;
    const local = (spots: Spot[]) => spots.map((spot) => place(plan, spot));
    const entry = stand.into[0];
    const bend: Spot[] = entry[1] === taxiV ? [] : [[entry[0], taxiV, taxiRadius]];
    return {
        direction,
        push: local(stand.push(direction)),
        out: local([
            ...stand.out(direction),
            [start, taxiV, taxiRadius],
            [start, holdV, 0],
            [start, 0, runwayRadius],
        ]),
        into: local([
            [exit, 0, runwayRadius],
            [exit, holdV, 0],
            [exit, taxiV, taxiRadius],
            ...bend,
            ...stand.into,
        ]),
    };
}
