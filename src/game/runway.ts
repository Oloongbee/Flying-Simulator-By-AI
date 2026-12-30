/** Runway-relative geometry shared by navigation, coach, scoring and scenarios. */
import { Vector3 } from "three";
import type { AircraftSpec, Airport, RunwayEnd, WeatherSettings } from "../core/types";

export const METRES_PER_NAUTICAL_MILE = 1852;
export const FEET_PER_METRE = 3.28084;
export const KNOTS_PER_METRE_PER_SECOND = 1.943844;

export interface RunwayTarget {
    airport: Airport;
    end: RunwayEnd;
}

export interface RunwayCoordinates {
    /** Metres past the threshold along the landing direction (negative before it). */
    along: number;
    /** Metres right of the centreline, as seen when landing. */
    cross: number;
}

export function runwayCoordinates(
    end: RunwayEnd,
    position: Vector3,
    target: RunwayCoordinates = { along: 0, cross: 0 }
): RunwayCoordinates {
    const radians = (end.heading * Math.PI) / 180;
    const east = position.x - end.threshold.x;
    const south = position.z - end.threshold.z;
    target.along = east * Math.sin(radians) - south * Math.cos(radians);
    target.cross = east * Math.cos(radians) + south * Math.sin(radians);
    return target;
}

export function pointOnRunway(
    end: RunwayEnd,
    along: number,
    cross: number,
    height: number,
    target = new Vector3()
): Vector3 {
    const radians = (end.heading * Math.PI) / 180;
    return target.set(
        end.threshold.x + along * Math.sin(radians) + cross * Math.cos(radians),
        end.threshold.y + height,
        end.threshold.z - along * Math.cos(radians) + cross * Math.sin(radians)
    );
}

/** Signed smallest difference `to - from` in degrees, -180 … 180. */
export function headingDifference(from: number, to: number): number {
    return ((((to - from) % 360) + 540) % 360) - 180;
}

/** Metres past the threshold at the start of a take-off, which keeps long tails on the runway. */
export const lineUpDistance = (spec: AircraftSpec) => Math.max(25, spec.length * 0.65);

/** The runway end with the most headwind; the first end in calm air. */
export function endIntoWind(airport: Airport, windDirection: number, windSpeed: number): RunwayEnd {
    const [first, second] = airport.ends;
    if (windSpeed < 1) return first;
    const firstAngle = Math.abs(headingDifference(first.heading, windDirection));
    const secondAngle = Math.abs(headingDifference(second.heading, windDirection));
    return secondAngle < firstAngle - 0.5 ? second : first;
}

/** The runway for a take-off: into the wind, unless mountains leave only one direction. */
export function departureRunway(airport: Airport, weather: WeatherSettings): RunwayTarget {
    const { landingEnd, ends } = airport;
    if (landingEnd !== undefined) return { airport, end: ends[landingEnd === 0 ? 1 : 0] };
    return { airport, end: endIntoWind(airport, weather.windDirection, weather.windSpeed) };
}

/** +1 right-hand pattern, -1 left-hand. The home airport keeps its pattern north of the runway. */
export function patternSide(target: RunwayTarget): 1 | -1 {
    if (target.airport.id !== "home") return -1;
    return -Math.sin((target.end.heading * Math.PI) / 180) > 0 ? 1 : -1;
}
