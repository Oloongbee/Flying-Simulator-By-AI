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

/** The player's stand on every island, metres along and right of the first runway direction. */
const ISLAND_STAND = { u: -700, v: 460 };

/** Airliner airport on an artificial island; `first` is the direction of the local u axis. */
function makeIslandAirport(
    id: string,
    name: string,
    center: Vector3,
    first: { designator: string; heading: number },
    second: { designator: string; heading: number }
): Airport {
    const radians = (first.heading * Math.PI) / 180;
    const [sine, cosine] = [Math.sin(radians), Math.cos(radians)];
    const { u, v } = ISLAND_STAND;
    const position = new Vector3(
        center.x + u * sine + v * cosine,
        center.y,
        center.z - u * cosine + v * sine
    );
    const heading = (first.heading + 270) % 360;
    const size = { length: 3800, width: 60 };
    return makeAirport(id, name, center, size, first, second, { position, heading }, "wideBody");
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

/**
 * Runway 16/34 in a northern mountain valley; the apron is on its east side. The valley is open
 * towards the south-east only, so aircraft arrive on runway 34.
 */
export const VALLEY_AIRPORT: Airport = {
    ...makeAirport(
        "valley",
        "云岭机场",
        new Vector3(9000, 250, -11000),
        { length: 1000, width: 23 },
        { designator: "16", heading: 160 },
        { designator: "34", heading: 340 },
        { position: new Vector3(9120, 250, -10960), heading: 250 },
        "turboprop"
    ),
    landingEnd: 1,
};

/**
 * Runway 09/27 on an artificial island south of the coast, built for airliners.
 * Taxiway, terminal and apron are south of the runway.
 */
export const HARBOR_AIRPORT = makeIslandAirport(
    "harbor",
    "沧海国际机场",
    new Vector3(6000, 8, 10500),
    { designator: "09", heading: 90 },
    { designator: "27", heading: 270 }
);

/** Runway 18/36 on an artificial island off the west coast; the terminal faces the land. */
export const WEST_AIRPORT = makeIslandAirport(
    "west",
    "西屿国际机场",
    new Vector3(-22300, 8, 1000),
    { designator: "36", heading: 360 },
    { designator: "18", heading: 180 }
);

/** Runway 17/35 on an artificial island off the east coast; the terminal faces the land. */
export const EAST_AIRPORT = makeIslandAirport(
    "east",
    "东礁国际机场",
    new Vector3(23200, 8, -9500),
    { designator: "17", heading: 170 },
    { designator: "35", heading: 350 }
);

/** Runway 09/27 on a flat cape of the north coast, below the mountains. */
export const NORTH_AIRPORT = makeAirport(
    "north",
    "北岬机场",
    new Vector3(2000, 18, -21700),
    { length: 2400, width: 45 },
    { designator: "09", heading: 90 },
    { designator: "27", heading: 270 },
    { position: new Vector3(1910, 18, -21460), heading: 0 },
    "narrowBody"
);

export const AIRPORTS: Airport[] = [
    HOME_AIRPORT,
    VALLEY_AIRPORT,
    HARBOR_AIRPORT,
    WEST_AIRPORT,
    EAST_AIRPORT,
    NORTH_AIRPORT,
];

/** Airports on artificial islands. They share one layout, turned to their runway. */
export const ISLAND_AIRPORTS: Airport[] = [HARBOR_AIRPORT, WEST_AIRPORT, EAST_AIRPORT];

/** Terrain is perfectly flat at airport elevation inside this radius, then blends into the hills. */
export const HOME_FLAT_RADIUS = 1700;
export const VALLEY_FLAT_RADIUS = 750;
export const NORTH_FLAT_RADIUS = 1500;

/**
 * An airport island is a flat rectangle around the runway centre: `u` metres along the first
 * runway direction, `v` metres to its right.
 */
export const ISLAND = { uMin: -2300, uMax: 2300, vMin: -350, vMax: 950 };

export const CITY_CENTER = { east: -7000, south: 2600 };
