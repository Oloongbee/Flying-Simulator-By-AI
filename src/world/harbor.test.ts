import { describe, expect, it } from "vitest";
import {
    harborHeight,
    ISLANDS,
    islandToWorld,
    harborSurface,
    SHORE_WIDTH,
    TAXI_V,
    PLAYER_STAND_U,
    STAND_V,
} from "./harbor/plan";
import {
    AIRPORTS,
    HARBOR_AIRPORT,
    HEIGHTMAP_SIZE,
    HOME_AIRPORT,
    ISLAND,
    NORTH_AIRPORT,
} from "./layout";
import { CELL_SIZE, createTerrainData, GRID_ORIGIN } from "./terrain-data";

const terrain = createTerrainData();
const cellIndex = (x: number, z: number): number =>
    Math.round((z - GRID_ORIGIN) / CELL_SIZE) * HEIGHTMAP_SIZE +
    Math.round((x - GRID_ORIGIN) / CELL_SIZE);
const { x: east, z: south, y: deck } = HARBOR_AIRPORT.center;

describe("harbor airport", () => {
    it("is flat on the runway, parallel taxiway and stand", () => {
        for (let u = -1900; u <= 1900; u += 95) {
            expect(terrain.heightAt(east + u, south)).toBe(deck);
            expect(terrain.heightAt(east + u, south + TAXI_V)).toBe(deck);
        }
        const { position } = HARBOR_AIRPORT.parking;
        expect(terrain.heightAt(position.x, position.z)).toBe(deck);
    });

    it("slopes down a revetment into the sea on every side", () => {
        const edge = east + ISLAND.uMax;
        expect(harborHeight(edge, south)).toBe(deck);
        expect(harborHeight(edge + SHORE_WIDTH / 2, south)).toBeCloseTo(deck / 2);
        expect(harborHeight(edge + SHORE_WIDTH, south)).toBeNull();
        const { uMin: west, vMin: north, vMax: southEdge } = ISLAND;
        for (const [u, v] of [
            [west - 600, 0],
            [ISLAND.uMax + 600, 0],
            [0, north - 600],
            [0, southEdge + 600],
        ]) {
            expect(terrain.heightAt(east + u, south + v)).toBe(0);
            expect(terrain.surfaceAt(east + u, south + v)).toBe("water");
        }
    });

    it("keeps both approaches clear of 1.5 degrees for 12 km", () => {
        const slope = Math.tan((1.5 * Math.PI) / 180);
        for (const { threshold, heading } of HARBOR_AIRPORT.ends) {
            const outward = heading === 90 ? -1 : 1;
            for (let distance = 500; distance <= 12000; distance += 100) {
                for (const lateral of [-150, 0, 150]) {
                    const x = threshold.x + outward * distance;
                    const height = terrain.heightAt(x, threshold.z + lateral);
                    expect(height).toBeLessThan(deck + distance * slope);
                }
            }
        }
    });

    it("reports surface kinds", () => {
        const kind = (u: number, v: number) => terrain.surfaceAt(east + u, south + v);
        expect(kind(0, 0)).toBe("runway");
        expect(kind(-1890, 29)).toBe("runway");
        expect(kind(500, TAXI_V)).toBe("taxiway");
        expect(kind(0, 100)).toBe("taxiway");
        expect(kind(PLAYER_STAND_U, STAND_V)).toBe("taxiway");
        expect(kind(500, 100)).toBe("grass");
        expect(kind(0, ISLAND.vMax + 10)).toBe("rough");
        expect(harborSurface(0, 0)).toBeNull();
    });
});

describe("every island airport", () => {
    it.each(ISLANDS)("$airport.name lies in the sea with a level runway and stand", (island) => {
        const { airport } = island;
        const { position } = airport.parking;
        expect(AIRPORTS).toContain(airport);
        for (const u of [-1890, 0, 1890]) {
            const point = islandToWorld(island, u, 0);
            expect(terrain.surfaceAt(point.east, point.south)).toBe("runway");
        }
        expect(terrain.surfaceAt(position.x, position.z)).toBe("taxiway");
        for (let u = ISLAND.uMin - 200; u <= ISLAND.uMax + 200; u += 50) {
            for (let v = ISLAND.vMin - 200; v <= ISLAND.vMax + 200; v += 50) {
                const point = islandToWorld(island, u, v);
                const under = terrain.heights[cellIndex(point.east, point.south)];
                expect(under).toBeLessThan(0);
            }
        }
    });
});

describe("approaches", () => {
    const open = AIRPORTS.filter(({ id }) => id !== "valley");
    it.each(open)("$name is clear of 1.5 degrees for 12 km at both ends", (airport) => {
        const slope = Math.tan((1.5 * Math.PI) / 180);
        for (const { threshold, heading } of airport.ends) {
            const radians = (heading * Math.PI) / 180;
            const [east, south] = [Math.sin(radians), -Math.cos(radians)];
            for (let distance = 500; distance <= 12000; distance += 100) {
                for (const lateral of [-150, 0, 150]) {
                    const x = threshold.x - east * distance - south * lateral;
                    const z = threshold.z - south * distance + east * lateral;
                    const limit = airport.elevation + distance * slope;
                    expect(terrain.heightAt(x, z)).toBeLessThan(limit);
                }
            }
        }
    });
});

describe("land airfields", () => {
    it.each([HOME_AIRPORT, NORTH_AIRPORT])("$name stands on level ground", (airport) => {
        const { center, elevation, runwayLength, parking } = airport;
        for (let u = -runwayLength / 2; u <= runwayLength / 2; u += 50) {
            for (const v of [-60, 0, 130, 300]) {
                expect(terrain.heightAt(center.x + u, center.z + v)).toBeCloseTo(elevation, 3);
            }
        }
        expect(terrain.heightAt(parking.position.x, parking.position.z)).toBeCloseTo(elevation, 3);
    });
});
