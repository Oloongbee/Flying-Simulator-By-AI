/** Chooses the way to a runway or a point: terrain, runway direction, turns and altitudes. */
import type { AircraftSpec, TerrainSampler } from "../core/types";
import type { RunwayTarget } from "../game/runway";
import { ahead, buildPath, distanceTo, turnRadius, wrapDegrees } from "./geometry";
import type { Corner, GroundPoint, PathPoint, Pose } from "./geometry";
import {
    climbGradient,
    DESCENT_GRADIENT,
    FOOT,
    interceptAltitude,
    interceptDistance,
    routeSpeed,
    slowingDistance,
} from "./performance";
import { CLEARANCE, safeAltitudes, type SafeAltitudes } from "./safe-altitude";

/** Highest cruise altitude, metres; tops every mountain of the island. */
export const CEILING = 2440;
/** Level metres before the entry, to slow down and settle. */
const LEVEL = 3000;
/** Straight ahead before the first turn, metres; tried in this order. */
const CLIMB_OUTS = [0, 4000, 8000, 12000];
const CLIMB_OUT_SPACING = 160;
/** Metres of detour that a full length final is worth. */
const PENALTY_SHORT_FINAL = 15000;

export type Destination =
    { kind: "runway"; options: RunwayTarget[] } | { kind: "point"; place: GroundPoint };

export interface RouteRequest {
    spec: AircraftSpec;
    terrain: Pick<TerrainSampler, "heightAt">;
    start: Pose;
    /** Metres above sea level. */
    altitude: number;
    /** Knots indicated. */
    speed: number;
    destination: Destination;
}

export interface Route {
    points: PathPoint[];
    /** Metres. */
    length: number;
    /** Null on the way to a point. */
    target: RunwayTarget | null;
    /** Where the final approach (or the circling) begins, metres along the path. */
    entry: number;
    cruise: number;
    entryAltitude: number;
    /** Metres to the end of the first turn, and the speed it is laid out for in knots. */
    turned: number;
    turnSpeed: number;
    /** True when the way is too short to lose the height. */
    tooHigh: boolean;
}

/** Altitude the descent allows `left` metres before the entry. */
export const descentAltitude = (entryAltitude: number, left: number): number =>
    entryAltitude + DESCENT_GRADIENT * Math.max(0, left - LEVEL);

interface Arrival {
    target: RunwayTarget | null;
    corners: Corner[];
    entry: GroundPoint;
    entryAltitude: number;
    penalty: number;
}

/** Radius of the circle flown over a chosen point, metres. */
export const circlingRadius = (spec: AircraftSpec): number =>
    turnRadius(spec.speeds.pattern, 1000) * 1.3;

/** The climb-out as closely spaced points, so that the ground below it is checked, too. */
function straight(start: Pose, length: number): PathPoint[] {
    const count = Math.round(length / CLIMB_OUT_SPACING);
    return Array.from({ length: count }, (_, index) => {
        const distance = index * CLIMB_OUT_SPACING;
        return { ...ahead(start, start.heading, distance), distance };
    });
}

/** Straight in, over a base leg from either side, or over a downwind leg on either side. */
function arrivals(spec: AircraftSpec, target: RunwayTarget): Arrival[] {
    const { airport, end } = target;
    const threshold = { east: end.threshold.x, south: end.threshold.z };
    const radius = turnRadius(spec.speeds.pattern, airport.elevation + 600);
    const width = radius * 2.3;
    return [1, 0.6].flatMap((share) => {
        const distance = interceptDistance(spec, share) + 1000 + radius;
        const entry = ahead(threshold, end.heading, -distance);
        const entryAltitude = interceptAltitude(spec, airport.elevation, share);
        const final = [entry, ahead(threshold, end.heading, 300)];
        const beside = (side: number) => ahead(entry, end.heading + 90 * side, width);
        const along = (side: number) => ahead(beside(side), end.heading, radius * 1.6);
        return [
            final,
            ...[1, -1].map((side) => [beside(side), ...final]),
            ...[1, -1].map((side) => [along(side), beside(side), ...final]),
        ].map((places) => ({
            target,
            corners: places.map((place) => ({ ...place, radius })),
            entry,
            entryAltitude,
            penalty: share < 1 ? PENALTY_SHORT_FINAL : 0,
        }));
    });
}

function pointArrival(spec: AircraftSpec, place: GroundPoint, floor: SafeAltitudes): Arrival {
    const radius = circlingRadius(spec);
    const wanted = Math.max(900, floor.around(place, radius * 1.6));
    const entryAltitude = Math.ceil(wanted / (500 * FOOT)) * 500 * FOOT;
    return {
        target: null,
        corners: [{ ...place, radius }],
        entry: place,
        entryAltitude,
        penalty: 0,
    };
}

export class RoutePlanner {
    private readonly floor: SafeAltitudes;
    private readonly gradient: number;

    constructor(private readonly request: RouteRequest) {
        this.floor = safeAltitudes(request.terrain);
        this.gradient = climbGradient(request.spec);
    }

    /** The shortest safe route, or null when mountains close it in at this altitude. */
    plan(): Route | null {
        const { spec, destination, start } = this.request;
        const choices =
            destination.kind === "point"
                ? [pointArrival(spec, destination.place, this.floor)]
                : destination.options.flatMap((target) => arrivals(spec, target));
        for (const climbOut of CLIMB_OUTS) {
            const from = ahead(start, start.heading, climbOut);
            const routes = choices.flatMap((arrival) => this.routes(arrival, from, climbOut));
            const best = routes.reduce<(typeof routes)[number] | null>(
                (least, each) => (!least || each.cost < least.cost ? each : least),
                null
            );
            if (best) return best.route;
        }
        return null;
    }

    private climbed(flown: number): number {
        return this.request.altitude + this.gradient * flown;
    }

    private routes(arrival: Arrival, from: GroundPoint, climbOut: number) {
        const { spec, speed, altitude, start } = this.request;
        const [first] = arrival.corners;
        const rest = distanceTo(first, arrival.entry);
        const way = this.floor.findWay(from, first, (floor, flown, place) => {
            const left = distanceTo(place, first) + rest;
            const lowest = Math.min(
                this.climbed(climbOut + flown),
                descentAltitude(arrival.entryAltitude, left),
                CEILING
            );
            // The last stretch before the first corner is checked on the finished path.
            return floor <= lowest || distanceTo(place, first) < 1500 || flown < 1500;
        });
        if (!way) return [];
        const enRoute = turnRadius(routeSpeed(spec), 1200);
        const corners = [
            ...way.map((place) => ({ ...place, radius: enRoute })),
            ...arrival.corners,
        ];
        const turnSpeed = Math.max(speed, spec.speeds.pattern, spec.speeds.minimumClean);
        const radius = turnRadius(turnSpeed, altitude + 200);
        const begin = { ...from, heading: start.heading };
        return ([1, -1] as const).flatMap((side) => {
            const path = buildPath(begin, side, radius, corners);
            if (!path) return [];
            const { points } = path;
            if (climbOut > 0) {
                for (const point of points) point.distance += climbOut;
                points.unshift(...straight(start, climbOut));
            }
            const turned = path.turned > 300 ? climbOut + path.turned : 0;
            const route = this.finish(arrival, points, { turned, turnSpeed });
            return route ? [{ route, cost: route.length + arrival.penalty }] : [];
        });
    }

    /** Altitudes of a finished path, or null when it comes too close to the ground. */
    private finish(
        arrival: Arrival,
        points: PathPoint[],
        turn: Pick<Route, "turned" | "turnSpeed">
    ): Route | null {
        const { altitude } = this.request;
        const length = points[points.length - 1].distance;
        const final = arrival.target ? distanceTo(arrival.entry, points[points.length - 1]) : 0;
        const entry = Math.max(0, length - final);
        const { entryAltitude } = arrival;
        let needed = entryAltitude;
        for (let index = 0; index < points.length; index += 2) {
            const { distance } = points[index];
            if (distance > entry) break;
            const need = this.needed(points, index);
            const lowest = Math.min(
                Math.max(this.climbed(distance), 0),
                descentAltitude(entryAltitude, entry - distance)
            );
            if (need > lowest || need > CEILING) return null;
            needed = Math.max(needed, need);
        }
        const step = 500 * FOOT;
        const usual = Math.floor(this.usualCruise(entry, entryAltitude) / step);
        const cruise = Math.max(Math.ceil(needed / step - 0.01), usual) * step;
        const lost = altitude - descentAltitude(entryAltitude, entry);
        const target = arrival.target;
        return {
            points,
            length,
            target,
            entry,
            cruise,
            entryAltitude,
            ...turn,
            tooHigh: !!target && (lost > 60 || this.tooFast(entry)),
        };
    }

    /** The altitude that leaves a quarter of the way for level flight. */
    private usualCruise(entry: number, entryAltitude: number): number {
        const { altitude, spec } = this.request;
        const slopes = 1 / this.gradient + 1 / DESCENT_GRADIENT;
        const ends = altitude / this.gradient + entryAltitude / DESCENT_GRADIENT;
        const apex = (Math.max(0, entry - LEVEL) * 0.75 + ends) / slopes;
        return Math.min(apex, (spec.autoflight ? 7000 : 3500) * FOOT);
    }

    private tooFast(entry: number): boolean {
        const { spec, speed } = this.request;
        return speed > spec.speeds.pattern + 25 && entry < slowingDistance(spec) * 0.6;
    }

    /** Terrain under the path plus a margin, both narrow at the start as after a take-off. */
    private needed(points: PathPoint[], index: number): number {
        const point = points[index];
        const before = points[Math.max(0, index - 1)];
        const after = points[Math.min(points.length - 1, index + 1)];
        const width = Math.min(900, 250 + point.distance * 0.06);
        const clearance = Math.min(CLEARANCE, 15 + point.distance * 0.025);
        const run = Math.max(1, distanceTo(before, after));
        const across = {
            east: -(after.south - before.south) / run,
            south: (after.east - before.east) / run,
        };
        let highest = 0;
        for (const share of [-1, -0.5, 0, 0.5, 1]) {
            const east = point.east + across.east * width * share;
            const south = point.south + across.south * width * share;
            highest = Math.max(highest, this.request.terrain.heightAt(east, south));
        }
        return highest + clearance;
    }
}

/** Course of the path at a point, degrees. */
export function courseAt(points: PathPoint[], index: number): number {
    const last = points.length - 1;
    const from = points[Math.min(index, last - 1)];
    const to = points[Math.min(index + 1, last)];
    return Math.atan2(to.east - from.east, from.south - to.south) * (180 / Math.PI);
}

export const turnBetween = (from: number, to: number): number => wrapDegrees(to - from);
