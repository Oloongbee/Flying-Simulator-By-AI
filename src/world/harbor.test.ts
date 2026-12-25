import { describe, expect, it } from "vitest";
import {
    harborHeight,
    harborSurface,
    SHORE_WIDTH,
    TAXI_V,
    PLAYER_STAND_U,
    STAND_V,
} from "./harbor/plan";
import { AIRPORTS, HARBOR_AIRPORT, HARBOR_ISLAND } from "./layout";
import { createTerrainData } from "./terrain-data";

const terrain = createTerrainData();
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
        const edge = east + HARBOR_ISLAND.east;
        expect(harborHeight(edge, south)).toBe(deck);
        expect(harborHeight(edge + SHORE_WIDTH / 2, south)).toBeCloseTo(deck / 2);
        expect(harborHeight(edge + SHORE_WIDTH, south)).toBeNull();
        const { west, north, south: southEdge } = HARBOR_ISLAND;
        for (const [u, v] of [
            [west - 600, 0],
            [HARBOR_ISLAND.east + 600, 0],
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
        expect(kind(0, HARBOR_ISLAND.south + 10)).toBe("rough");
        expect(harborSurface(0, 0)).toBeNull();
    });

    it("is listed with the other airports", () => {
        expect(AIRPORTS).toContain(HARBOR_AIRPORT);
    });
});
