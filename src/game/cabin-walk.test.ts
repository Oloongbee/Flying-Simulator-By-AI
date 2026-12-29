import { describe, expect, it } from "vitest";
import {
    AFT_BLOCK,
    AISLE,
    AREAS,
    FLOOR,
    FORWARD_BLOCK,
    placeName,
    ROWS,
    rowStation,
    SEAT,
    wallAt,
} from "../aircraft/a320/cabin/layout";
import type { Cabin } from "../core/types";
import { CabinWalker, returnCall, stayReason } from "./cabin-walk";

const STEP = 1 / 60;
const cabin: Cabin = { floor: FLOOR, areas: AREAS, seat: SEAT, placeName, setWalker: () => {} };

const keys = (...codes: string[]) => ({
    held: new Set(codes),
    axis: () => 0,
});

function walk(walker: CabinWalker, seconds: number, yaw: number, ...codes: string[]): void {
    for (let time = 0; time < seconds; time += STEP) walker.update(STEP, keys(...codes), yaw);
}

describe("walking through the A320 cabin", () => {
    it("goes from the pilots' seats to the aft galley and back", () => {
        const walker = new CabinWalker(cabin);
        expect(walker.placeName).toBe("驾驶舱");
        expect(walker.atSeat).toBe(true);
        walk(walker, 3, Math.PI, "KeyW");
        expect(walker.atSeat).toBe(false);
        walk(walker, 25, Math.PI, "KeyW");
        expect(walker.placeName).toBe("后厨房");
        walk(walker, 25, 0, "KeyW");
        expect(walker.placeName).toBe("驾驶舱");
        expect(walker.atSeat).toBe(true);
    });

    it("finds the aisle again after stepping aside at the door", () => {
        const walker = new CabinWalker(cabin);
        walk(walker, 1.7, Math.PI, "KeyW");
        // Facing aft, D is towards the left side of the aircraft.
        walk(walker, 0.35, Math.PI, "KeyD");
        expect(walker.position.x).toBeLessThan(-0.3);
        walk(walker, 6, Math.PI, "KeyW");
        expect(walker.placeName).toMatch(/排$/);
    });

    it("never enters a seat row, a wall or a block, whichever way the keys push", () => {
        const walker = new CabinWalker(cabin);
        const codes = ["KeyW", "KeyA", "KeyS", "KeyD"];
        const visited = new Set<string>();
        for (let i = 0; i < 1500; i++) {
            const yaw = i * 2.399;
            walk(walker, 0.3, i % 3 ? Math.PI : yaw, codes[(i * 7) % 4 === 1 ? 1 : 0], "ShiftLeft");
            const { x, z } = walker.position;
            visited.add(walker.placeName);
            expect(Math.abs(x)).toBeLessThan(wallAt(z, 1) - 0.2);
            for (let row = 0; row < ROWS; row++) {
                const beside = z > rowStation(row) - 0.35 && z < rowStation(row) + 0.35;
                if (beside) expect(Math.abs(x)).toBeLessThan(AISLE);
            }
            for (const block of [FORWARD_BLOCK, AFT_BLOCK]) {
                if (z > block.front && z < block.aft) {
                    expect(Math.abs(x)).toBeLessThan(block.inner - 0.1);
                }
            }
        }
        expect(visited.size).toBeGreaterThan(5);
    });
});

describe("leaving the seat", () => {
    const flight = (height: number, changes = {}) => {
        const state = {
            crashed: null,
            onGround: height === 0,
            heightAboveGround: height,
            groundSpeed: height === 0 ? 0 : 130,
            verticalSpeed: 0,
        };
        return { state, autopilot: true, parkingBrake: false, engineFailed: false, ...changes };
    };

    it("needs the autopilot in the air and the parking brake on the ground", () => {
        expect(stayReason(flight(1500))).toBeNull();
        expect(stayReason(flight(1500, { autopilot: false }))).toContain("自动驾驶");
        expect(stayReason(flight(200))).toContain("太低");
        expect(stayReason(flight(0))).toContain("停机刹车");
        expect(stayReason(flight(0, { parkingBrake: true }))).toBeNull();
    });

    it("calls the captain back when the aircraft needs a pilot", () => {
        expect(returnCall(flight(1500))).toBe("");
        expect(returnCall(flight(1500, { autopilot: false }))).toContain("自动驾驶已断开");
        expect(returnCall(flight(1500, { engineFailed: true }))).toContain("发动机停车");
        const landing = flight(400);
        landing.state.verticalSpeed = -4;
        expect(returnCall(landing)).toContain("快落地");
        const rolling = flight(0, { parkingBrake: true });
        rolling.state.groundSpeed = 3;
        expect(returnCall(rolling)).toContain("飞机在动");
    });
});
