/** Fixed world layout shared by terrain generation, airport geometry, tests and game scenarios. */
import { Vector3 } from "three";
import type { AircraftClass, Airport, RunwayEnd } from "../core/types";

export const WORLD_EXTENT = 49152;
export const HEIGHTMAP_SIZE = 1024;
export const SEA_LEVEL = 0;

function makeEnd(designator: string, heading: number, center: Vector3, length: number): RunwayEnd {
    const radians = (heading * Math.PI) / 180;
    const threshold = new Vector3(
        center.x - (Math.sin(radians) * length) / 2,
        center.y,
        center.z + (Math.cos(radians) * length) / 2
    );
    return { designator, heading, threshold };
}

function makeAirport(
    id: string,
    name: string,
    center: Vector3,
    size: { length: number; width: number },
    first: { designator: string; heading: number },
    second: { designator: string; heading: number },
    parking: { position: Vector3; heading: number },
    maximumClass: AircraftClass
): Airport {
    return {
        id,
        name,
        elevation: center.y,
        center,
        runwayLength: size.length,
        runwayWidth: size.width,
        ends: [
            makeEnd(first.designator, first.heading, center, size.length),
            makeEnd(second.designator, second.heading, center, size.length),
        ],
        parking,
        maximumClass,
    };
}

/** Taxiway and apron lie on the south side of runway 09/27, so the traffic pattern stays north. */
export const HOME_AIRPORT = makeAirport(
    "home",
    "青屿机场",
    new Vector3(0, 12, 0),
    { length: 1600, width: 30 },
    { designator: "09", heading: 90 },
    { designator: "27", heading: 270 },
    { position: new Vector3(-60, 12, 190), heading: 0 },
    "turboprop"
);

/** Runway 16/34 in a northern mountain valley; the apron is on its east side. */
export const VALLEY_AIRPORT = makeAirport(
    "valley",
    "云岭机场",
    new Vector3(9000, 250, -11000),
    { length: 1000, width: 23 },
    { designator: "16", heading: 160 },
    { designator: "34", heading: 340 },
    { position: new Vector3(9120, 250, -10960), heading: 250 },
    "turboprop"
);

/**
 * Runway 09/27 on an artificial island south of the coast, built for airliners.
 * Taxiway, terminal and apron are south of the runway.
 */
export const HARBOR_AIRPORT = makeAirport(
    "harbor",
    "沧海国际机场",
    new Vector3(6000, 8, 10500),
    { length: 3800, width: 60 },
    { designator: "09", heading: 90 },
    { designator: "27", heading: 270 },
    { position: new Vector3(5300, 8, 10960), heading: 0 },
    "wideBody"
);

export const AIRPORTS: Airport[] = [HOME_AIRPORT, VALLEY_AIRPORT, HARBOR_AIRPORT];

/** Terrain is perfectly flat at airport elevation inside this radius, then blends into the hills. */
export const HOME_FLAT_RADIUS = 1700;
export const VALLEY_FLAT_RADIUS = 750;

/** The harbor island is a flat rectangle around its airport (metres from the runway centre). */
export const HARBOR_ISLAND = { west: -2300, east: 2300, north: -350, south: 950 };

export const CITY_CENTER = { east: -7000, south: 2600 };
