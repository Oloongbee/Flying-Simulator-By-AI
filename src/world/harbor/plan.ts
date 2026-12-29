/**
 * Pure layout of the island airports: island shape, paved areas and the harbor's causeway.
 * Local coordinates: u metres along the first runway direction, v metres to its right. At the
 * harbor these are east and south.
 */
import type { Airport, SurfaceKind } from "../../core/types";
import { HARBOR_AIRPORT, ISLAND, ISLAND_AIRPORTS } from "../layout";

export const DECK = HARBOR_AIRPORT.elevation;

/** Rock revetment: metres outwards to the waterline and to its foot, and its slope. */
export const SHORE_WIDTH = 20;
export const TOE_WIDTH = 30;
export const SHORE_SLOPE = DECK / SHORE_WIDTH;

export interface Area {
    uMin: number;
    uMax: number;
    vMin: number;
    vMax: number;
}

const area = (uMin: number, uMax: number, vMin: number, vMax: number): Area => ({
    uMin,
    uMax,
    vMin,
    vMax,
});

const HALF_LENGTH = HARBOR_AIRPORT.runwayLength / 2;
const HALF_WIDTH = HARBOR_AIRPORT.runwayWidth / 2;

export const RUNWAY = area(-HALF_LENGTH, HALF_LENGTH, -HALF_WIDTH, HALF_WIDTH);
export const RUNWAY_SHOULDER = area(-HALF_LENGTH - 60, HALF_LENGTH + 60, -37.5, 37.5);

export const TAXI_V = 200;
export const TAXI_HALF = 15;
export const HOLD_V = 100;
/** Centres of the links between runway and parallel taxiway: both ends and three exits. */
export const CONNECTORS = [-HALF_LENGTH + 20, -950, 0, 900, HALF_LENGTH - 20];

export const TAXIWAYS: Area[] = [
    area(-HALF_LENGTH + 5, HALF_LENGTH - 5, TAXI_V - TAXI_HALF, TAXI_V + TAXI_HALF),
    ...CONNECTORS.map((u) => area(u - TAXI_HALF, u + TAXI_HALF, HALF_WIDTH, TAXI_V - TAXI_HALF)),
];

export const APRONS: Area[] = [
    area(-1150, -150, TAXI_V + TAXI_HALF, 580),
    area(40, 380, TAXI_V + TAXI_HALF, 490),
    area(440, 880, TAXI_V + TAXI_HALF, 480),
];

export const CAR_PARK = area(-920, -480, 675, 785);
export const ACCESS_ROAD = area(-1100, ISLAND.uMax, 813, 827);

export const STAND_V = HARBOR_AIRPORT.parking.position.z - HARBOR_AIRPORT.center.z;
export const PLAYER_STAND_U = HARBOR_AIRPORT.parking.position.x - HARBOR_AIRPORT.center.x;

/** Deck centreline from the harbor island's east edge to the mainland, world [east, south]. */
export const CAUSEWAY: ReadonlyArray<[number, number]> = [
    [HARBOR_AIRPORT.center.x + ISLAND.uMax, HARBOR_AIRPORT.center.z + 820],
    [8900, 11320],
    [9180, 11180],
    [9300, 10880],
    [9300, 5150],
    [9300, 4850],
];

/** Road on the mainland from the causeway to the nearest village road. */
export const SHORE_ROAD: ReadonlyArray<{ east: number; south: number }> = [
    [9300, 4860],
    [9310, 3900],
    [9150, 3000],
    [8750, 2000],
    [8200, 900],
].flatMap(([east, south], index, points) => {
    if (index === points.length - 1) return [{ east, south }];
    const [nextEast, nextSouth] = points[index + 1];
    return Array.from({ length: 10 }, (_, step) => ({
        east: east + ((nextEast - east) * step) / 10,
        south: south + ((nextSouth - south) * step) / 10,
    }));
});

export function isOnShoreRoad(east: number, south: number): boolean {
    if (south > 4900 || south < 880 || east < 8150 || east > 9350) return false;
    // Points are under 100 m apart, so test the segments.
    return SHORE_ROAD.some((point, index) => {
        const next = SHORE_ROAD[index + 1];
        if (!next) return false;
        const alongX = next.east - point.east;
        const alongZ = next.south - point.south;
        const t =
            ((east - point.east) * alongX + (south - point.south) * alongZ) /
            (alongX * alongX + alongZ * alongZ);
        const clamped = Math.min(1, Math.max(0, t));
        return (
            Math.hypot(
                east - point.east - alongX * clamped,
                south - point.south - alongZ * clamped
            ) < 14
        );
    });
}

/** World position and direction of one island. */
export interface IslandFrame {
    airport: Airport;
    /** Unit vector of the local u axis; v is a quarter turn to its right. */
    forwardEast: number;
    forwardSouth: number;
    /** three.js rotation.y that maps local +X to +u and local +Z to +v. */
    yaw: number;
}

export const ISLANDS: IslandFrame[] = ISLAND_AIRPORTS.map((airport) => {
    const radians = (airport.ends[0].heading * Math.PI) / 180;
    const forwardEast = Math.sin(radians);
    const forwardSouth = -Math.cos(radians);
    return { airport, forwardEast, forwardSouth, yaw: Math.atan2(-forwardSouth, forwardEast) };
});

export function islandToWorld(
    { airport, forwardEast, forwardSouth }: IslandFrame,
    u: number,
    v: number
): { east: number; south: number } {
    return {
        east: airport.center.x + u * forwardEast - v * forwardSouth,
        south: airport.center.z + u * forwardSouth + v * forwardEast,
    };
}

const spot = { u: 0, v: 0, distance: Infinity };

/** Nearest island: local coordinates and metres outside its flat rectangle, 0 inside it. */
function nearestIsland(east: number, south: number): typeof spot {
    spot.distance = Infinity;
    for (const { airport, forwardEast, forwardSouth } of ISLANDS) {
        const dx = east - airport.center.x;
        const dz = south - airport.center.z;
        const u = dx * forwardEast + dz * forwardSouth;
        const v = -dx * forwardSouth + dz * forwardEast;
        const outsideU = Math.max(ISLAND.uMin - u, u - ISLAND.uMax, 0);
        const outsideV = Math.max(ISLAND.vMin - v, v - ISLAND.vMax, 0);
        const distance = Math.hypot(outsideU, outsideV);
        if (distance < spot.distance) Object.assign(spot, { u, v, distance });
    }
    return spot;
}

export function islandDistance(east: number, south: number): number {
    return nearestIsland(east, south).distance;
}

/** Ground height of an island above sea level, or null where the sea or mainland applies. */
export function harborHeight(east: number, south: number): number | null {
    const distance = islandDistance(east, south);
    return distance < SHORE_WIDTH ? DECK - distance * SHORE_SLOPE : null;
}

const within = (rect: Area, u: number, v: number): boolean =>
    u >= rect.uMin && u <= rect.uMax && v >= rect.vMin && v <= rect.vMax;

export function harborSurface(east: number, south: number): SurfaceKind | null {
    const { u, v, distance } = nearestIsland(east, south);
    if (distance >= SHORE_WIDTH) return null;
    if (distance > 0) return "rough";
    if (within(RUNWAY, u, v)) return "runway";
    const paved = [RUNWAY_SHOULDER, ...TAXIWAYS, ...APRONS, CAR_PARK, ACCESS_ROAD];
    return paved.some((rect) => within(rect, u, v)) ? "taxiway" : "grass";
}
