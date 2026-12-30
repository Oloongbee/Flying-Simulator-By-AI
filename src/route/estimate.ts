/** How long a flight between two runways takes, before anybody has taken off. */
import type { AircraftSpec, Airport, TerrainSampler, WeatherSettings } from "../core/types";
import { endIntoWind, lineUpDistance, pointOnRunway, type RunwayTarget } from "../game/runway";
import { ahead, type GroundPoint } from "./geometry";
import { routeSpeed } from "./performance";
import { RoutePlanner, type Destination } from "./planner";

/** Metres flown straight on after the take-off, and the height reached above the runway. */
const TAKEOFF_RUN = 3000;
const TAKEOFF_HEIGHT = 90;

/** Where a route begins that is planned on the ground. */
export const afterTakeoff = (place: GroundPoint, heading: number, elevation: number) => ({
    start: { ...ahead(place, heading, TAKEOFF_RUN), heading },
    altitude: elevation + TAKEOFF_HEIGHT,
});

/** Runways the wind allows for a landing. */
export function landingRunways(airport: Airport, weather: WeatherSettings): RunwayTarget[] {
    const { windDirection, windSpeed } = weather;
    if (airport.landingEnd !== undefined) {
        return [{ airport, end: airport.ends[airport.landingEnd] }];
    }
    // Next to no wind: whichever direction is closer.
    if (windSpeed < 3) return airport.ends.map((end) => ({ airport, end }));
    return [{ airport, end: endIntoWind(airport, windDirection, windSpeed) }];
}

/** Seconds for the rest of a route: all of it, and the part before the approach, in metres. */
export function secondsFor(spec: AircraftSpec, left: number, toEntry: number): number {
    const { pattern, final } = spec.speeds;
    const slow = Math.min(toEntry, 9000);
    const enRoute = (toEntry - slow) / (routeSpeed(spec) * 0.5144 * 1.07);
    const approach = left - toEntry;
    const mean = (pattern + final) / 2;
    // Accelerating and turning take a little longer than the straight legs.
    return 1.1 * (enRoute + slow / (pattern * 0.55) + approach / (mean * 0.53));
}

/** Null when there is no safe way. */
export function secondsToFly(
    spec: AircraftSpec,
    terrain: Pick<TerrainSampler, "heightAt">,
    { airport, end }: RunwayTarget,
    options: RunwayTarget[]
): number | null {
    const { x, z } = pointOnRunway(end, lineUpDistance(spec), 0, 0);
    const place = { east: x, south: z };
    const destination: Destination = { kind: "runway", options };
    const speed = spec.speeds.initialClimb;
    const begin = afterTakeoff(place, end.heading, airport.elevation);
    const route = new RoutePlanner({ spec, terrain, destination, speed, ...begin }).plan();
    return route && secondsFor(spec, route.length, route.entry);
}
