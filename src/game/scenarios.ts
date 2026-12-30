/** Scenario start states computed from airport geometry, the aircraft and the chosen weather. */
import { Vector3 } from "three";
import { AIRCRAFT_SPECS } from "../core/aircraft-specs";
import { CLEAR_SKY } from "../core/sky";
import type {
    AircraftId,
    AircraftSpec,
    Airport,
    SkyConditions,
    TimeOfDay,
    WeatherSettings,
} from "../core/types";
import { landingRunways } from "../route/estimate";
import { HARBOR_AIRPORT, HOME_AIRPORT, VALLEY_AIRPORT } from "../world/layout";
import { isJet, isLight } from "./aircraft-profile";
import { lowVisibilityWeather } from "./decision";
import { gliderStart } from "./glider-scenarios";
import { randomSeed } from "./random";
import {
    departureRunway,
    endIntoWind,
    lineUpDistance,
    METRES_PER_NAUTICAL_MILE,
    pointOnRunway,
    type RunwayTarget,
} from "./runway";
import {
    approachHeightFeet,
    findScenario,
    type ScenarioDefinition,
    type ScenarioId,
} from "./scenario-catalog";

export * from "./scenario-catalog";

export type Difficulty = "beginner" | "standard" | "realistic";

export const AUTOLAND_DISTANCE = 12;
export const AUTOLAND_HEIGHT_FEET = 3000;

export interface ScenarioOptions {
    difficulty: Difficulty;
    timeOfDay: TimeOfDay;
    weather: WeatherSettings;
    /** Defaults to a clear sky. */
    sky?: SkyConditions;
    /** Defaults to the Cessna. */
    aircraft?: AircraftId;
    /** A flight from one airport to another, instead of the usual places. */
    leg?: { from: Airport; to: Airport };
    /** Repeats the random draw of the emergency scenarios. */
    seed?: number;
}

export type StartState =
    | { kind: "ground"; position: Vector3; heading: number; engineRunning: boolean }
    | {
          kind: "air";
          position: Vector3;
          heading: number;
          airspeedKnots: number;
          flaps: number;
          /** Null: the session asks the physics for the throttle holding this condition. */
          throttle: number | null;
          gearDown: boolean;
          /** Flight path angle of the start, degrees. */
          pathDegrees: number;
      };

export interface ScenarioSetup {
    aircraft: AircraftId;
    definition: ScenarioDefinition;
    start: StartState;
    /** Runway the navigation and coach refer to. */
    target: RunwayTarget;
    /** Runway used for the take-off; differs from `target` on a transfer. */
    departure: RunwayTarget;
    weather: WeatherSettings;
    sky: SkyConditions;
    timeOfDay: TimeOfDay;
    difficulty: Difficulty;
    seed: number;
}

function airportFor(spec: AircraftSpec, id: ScenarioId): Airport {
    if (isJet(spec)) return HARBOR_AIRPORT;
    if (spec.engineKind === "none") return HOME_AIRPORT;
    return !isLight(spec) && id === "nightLanding" ? HARBOR_AIRPORT : HOME_AIRPORT;
}

function freeFlightStart(spec: AircraftSpec, airport: Airport): StartState {
    if (isLight(spec)) {
        return {
            kind: "air",
            position: new Vector3(-1500, airport.elevation + 914, -1200),
            heading: 90,
            airspeedKnots: 100,
            flaps: 0,
            throttle: 0.7,
            gearDown: true,
            pathDegrees: 0,
        };
    }
    const { x, y, z } = airport.center;
    return {
        kind: "air",
        position: new Vector3(x - 5000, y + 1500, z - 2500),
        heading: 90,
        airspeedKnots: spec.speeds.cruise,
        flaps: 0,
        throttle: null,
        gearDown: false,
        pathDegrees: 0,
    };
}

function approachStart(spec: AircraftSpec, runway: RunwayTarget, id: ScenarioId): StartState {
    const { end } = runway;
    const autoland = id === "autoland";
    const light = isLight(spec);
    const miles = autoland ? AUTOLAND_DISTANCE : light ? 3 : spec.pattern.finalLength;
    const feet = autoland ? AUTOLAND_HEIGHT_FEET : approachHeightFeet(spec);
    const air = {
        kind: "air" as const,
        position: pointOnRunway(end, -miles * METRES_PER_NAUTICAL_MILE, 0, feet * 0.3048),
        heading: end.heading,
    };
    if (light) {
        const throttle = 0.22;
        return { ...air, airspeedKnots: 75, flaps: 10, throttle, gearDown: true, pathDegrees: -3 };
    }
    return {
        ...air,
        airspeedKnots: autoland ? spec.speeds.pattern : spec.speeds.base,
        flaps: autoland ? spec.flaps.pattern : spec.flaps.base,
        throttle: null,
        gearDown: !spec.retractableGear,
        pathDegrees: autoland ? 0 : -3,
    };
}

export function buildScenario(id: ScenarioId, options: ScenarioOptions): ScenarioSetup {
    const aircraft = options.aircraft ?? "c172";
    const spec = AIRCRAFT_SPECS[aircraft];
    const definition = findScenario(id, aircraft);
    let weather = { ...options.weather };
    let sky = { ...(options.sky ?? CLEAR_SKY) };
    const seed = options.seed ?? randomSeed();
    // The menu's weather does not make the low visibility approach any easier.
    if (definition.id === "lowVisibility") {
        const { elevation } = airportFor(spec, definition.id);
        ({ weather, sky } = lowVisibilityWeather(seed, elevation));
    }
    let timeOfDay = options.timeOfDay;
    if (definition.id === "nightLanding") timeOfDay = "night";
    if (definition.id === "crosswind") {
        weather.windDirection = 180;
        weather.windSpeed = Math.max(weather.windSpeed, 11);
        weather.gustSpeed = Math.max(weather.gustSpeed, weather.windSpeed + 5);
        weather.turbulence = Math.max(weather.turbulence, 0.25);
    }
    const runwayAt = (airport: Airport): RunwayTarget => ({
        airport,
        end: endIntoWind(airport, weather.windDirection, weather.windSpeed),
    });
    const home = runwayAt(airportFor(spec, definition.id));
    const lineUp: StartState = {
        kind: "ground",
        position: pointOnRunway(home.end, lineUpDistance(spec), 0, 0),
        heading: home.end.heading,
        engineRunning: true,
    };
    const base = {
        aircraft,
        definition,
        weather,
        sky,
        seed,
        timeOfDay,
        difficulty: options.difficulty,
        target: home,
        departure: home,
    };
    if (options.leg) {
        const { from, to } = options.leg;
        const departure = departureRunway(from, weather);
        const { end } = departure;
        const position = pointOnRunway(end, lineUpDistance(spec), 0, 0);
        const start: StartState = { ...lineUp, position, heading: end.heading };
        const target = from === to ? departure : landingRunways(to, weather)[0];
        const flight: ScenarioDefinition = { ...definition, plan: "transfer" };
        return { ...base, definition: flight, start, departure, target };
    }
    if (spec.engineKind === "none") {
        const grounded = definition.id === "winch" || definition.id === "cableBreak";
        const start = grounded ? lineUp : gliderStart(definition.id, home, weather, timeOfDay);
        return { ...base, start };
    }
    switch (definition.id) {
        case "takeoff":
        case "pattern":
        case "engineFailure":
            return { ...base, start: lineUp };
        case "transfer":
            if (isJet(spec)) return { ...base, start: lineUp };
            return { ...base, start: lineUp, target: runwayAt(VALLEY_AIRPORT) };
        case "coldStart": {
            const { position, heading } = home.airport.parking;
            const start: StartState = {
                kind: "ground",
                position: position.clone(),
                heading,
                engineRunning: false,
            };
            return { ...base, start };
        }
        case "aerobatics": {
            const { center, elevation } = home.airport;
            const start: StartState = {
                kind: "air",
                position: new Vector3(center.x - 6000, elevation + 3048, center.z - 2500),
                heading: 90,
                airspeedKnots: 450,
                flaps: 0,
                throttle: null,
                gearDown: false,
                pathDegrees: 0,
            };
            return { ...base, start };
        }
        case "freeFlight":
            return { ...base, start: freeFlightStart(spec, home.airport) };
        default:
            return { ...base, start: approachStart(spec, home, definition.id) };
    }
}
