/** Airport-local frames and the paved layout shared by meshes, surfaceAt and tree exclusion. */
import type { Airport, SurfaceKind } from "../../core/types";
import { islandDistance } from "../harbor/plan";
import { HOME_AIRPORT, NORTH_AIRPORT, VALLEY_AIRPORT } from "../layout";

export interface Rect {
    uMin: number;
    uMax: number;
    vMin: number;
    vMax: number;
}

/**
 * u runs along the runway in the direction of ends[0].heading, v to its right. `side` is the sign
 * of v on which taxiway and apron lie.
 */
export interface Airfield {
    airport: Airport;
    side: 1 | -1;
    forwardEast: number;
    forwardSouth: number;
    taxiOffset: number;
    taxiWidth: number;
    connectors: number[];
    stubU: number;
    apron: Rect;
    taxiways: Rect[];
    /** Extent of the built-up side, in |v|. */
    facilityDepth: number;
}

function rect(uMin: number, uMax: number, vFirst: number, vSecond: number, side: number): Rect {
    const first = vFirst * side;
    const second = vSecond * side;
    return { uMin, uMax, vMin: Math.min(first, second), vMax: Math.max(first, second) };
}

interface AirfieldSpec {
    airport: Airport;
    side: 1 | -1;
    taxiOffset: number;
    taxiWidth: number;
    connectors: number[];
    stubU: number;
    apronU: [number, number];
    apronV: [number, number];
    facilityDepth: number;
}

function makeAirfield(spec: AirfieldSpec): Airfield {
    const { airport, side, taxiOffset, taxiWidth, connectors, stubU, apronU, apronV } = spec;
    const radians = (airport.ends[0].heading * Math.PI) / 180;
    const half = taxiWidth / 2;
    const uFirst = Math.min(...connectors) - half;
    const uLast = Math.max(...connectors) + half;
    const taxiways = [rect(uFirst, uLast, taxiOffset - half, taxiOffset + half, side)];
    for (const u of connectors) {
        const inner = airport.runwayWidth / 2;
        taxiways.push(rect(u - half, u + half, inner, taxiOffset - half, side));
    }
    taxiways.push(rect(stubU - half, stubU + half, taxiOffset + half, apronV[0], side));
    return {
        airport,
        side,
        forwardEast: Math.sin(radians),
        forwardSouth: -Math.cos(radians),
        taxiOffset,
        taxiWidth,
        connectors,
        stubU,
        apron: rect(apronU[0], apronU[1], apronV[0], apronV[1], side),
        taxiways,
        facilityDepth: spec.facilityDepth,
    };
}

export const HOME_FIELD = makeAirfield({
    airport: HOME_AIRPORT,
    side: 1,
    taxiOffset: 100,
    taxiWidth: 12,
    connectors: [-786, 0, 786],
    stubU: -60,
    apronU: [-170, 90],
    apronV: [140, 240],
    facilityDepth: 330,
});

export const VALLEY_FIELD = makeAirfield({
    airport: VALLEY_AIRPORT,
    side: -1,
    taxiOffset: 55,
    taxiWidth: 9,
    connectors: [-488, 488],
    stubU: 79,
    apronU: [35, 145],
    apronV: [76, 125],
    facilityDepth: 190,
});

export const NORTH_FIELD = makeAirfield({
    airport: NORTH_AIRPORT,
    side: 1,
    taxiOffset: 130,
    taxiWidth: 18,
    connectors: [-1180, 0, 1180],
    stubU: -90,
    apronU: [-240, 120],
    apronV: [175, 300],
    facilityDepth: 380,
});

export const AIRFIELDS: Airfield[] = [HOME_FIELD, VALLEY_FIELD, NORTH_FIELD];

export function toWorld(field: Airfield, u: number, v: number): { east: number; south: number } {
    const { center } = field.airport;
    return {
        east: center.x + u * field.forwardEast - v * field.forwardSouth,
        south: center.z + u * field.forwardSouth + v * field.forwardEast,
    };
}

export function toLocal(field: Airfield, east: number, south: number): { u: number; v: number } {
    const dx = east - field.airport.center.x;
    const dz = south - field.airport.center.z;
    return {
        u: dx * field.forwardEast + dz * field.forwardSouth,
        v: -dx * field.forwardSouth + dz * field.forwardEast,
    };
}

/** three.js rotation.y that maps local +X to +u and local +Z to +v. */
export function fieldYaw(field: Airfield): number {
    return Math.atan2(-field.forwardSouth, field.forwardEast);
}

function inside(area: Rect, u: number, v: number): boolean {
    return u >= area.uMin && u <= area.uMax && v >= area.vMin && v <= area.vMax;
}

export function surfaceAt(east: number, south: number): SurfaceKind | null {
    for (const field of AIRFIELDS) {
        const { u, v } = toLocal(field, east, south);
        const halfLength = field.airport.runwayLength / 2;
        if (Math.abs(u) > halfLength + 100 || Math.abs(v) > 320) {
            continue;
        }
        if (Math.abs(u) <= halfLength && Math.abs(v) <= field.airport.runwayWidth / 2) {
            return "runway";
        }
        if (inside(field.apron, u, v) || field.taxiways.some((area) => inside(area, u, v))) {
            return "taxiway";
        }
    }
    return null;
}

/** True where no vegetation or town house may stand: strips, approach funnels and facilities. */
export function isAirportClear(east: number, south: number): boolean {
    if (islandDistance(east, south) < 60) {
        return true;
    }
    for (const field of AIRFIELDS) {
        const { u, v } = toLocal(field, east, south);
        const along = Math.abs(u) - field.airport.runwayLength / 2;
        if (along > 1500) {
            continue;
        }
        if (along <= 60) {
            const depth = v * field.side;
            if (depth > -80 && depth < field.facilityDepth) {
                return true;
            }
            if (Math.abs(v) < 105) {
                return true;
            }
        } else if (Math.abs(v) < 90 + along * 0.15) {
            return true;
        }
    }
    return false;
}
