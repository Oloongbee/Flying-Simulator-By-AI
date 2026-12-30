import { describe, expect, it } from "vitest";
import { A320_CABIN } from "../aircraft/a320/cabin-plan";
import { A380_CABIN } from "../aircraft/a380/cabin-plan";
import { B747_CABIN } from "../aircraft/b747/cabin-plan";
import {
    DeckShape,
    obstacles,
    placeName,
    seatPlaces,
    type CabinPlan,
} from "../aircraft/cabin/plan";
import { soundPlace } from "../aircraft/cabin/sound-place";
import type { Cabin, WalkArea } from "../core/types";
import { CabinWalker, returnCall, stayReason } from "./cabin-walk";

const STEP = 1 / 60;
const PLANS = { A320: A320_CABIN, 747: B747_CABIN, A380: A380_CABIN };
const AFT = Math.PI;

const cabinOf = (plan: CabinPlan): Cabin => ({
    areas: plan.areas,
    seat: plan.seat,
    freeSeats: plan.decks.flatMap((deck) =>
        deck.sections.flatMap((section) => seatPlaces(deck, section)).filter((seat) => !seat.taken)
    ),
    placeName: (point) => placeName(plan, point),
    soundAt: (point) => soundPlace(plan, point),
    setWalker: () => {},
});

const keys = (...codes: string[]) => ({
    held: new Set(codes),
    axis: () => 0,
});

function walk(walker: CabinWalker, seconds: number, yaw: number, ...codes: string[]): void {
    for (let time = 0; time < seconds; time += STEP) walker.update(STEP, keys(...codes), yaw);
}

const height = (area: WalkArea, z: number) => {
    const { floor, aftFloor = floor, front, aft } = area;
    return floor + ((aftFloor - floor) * (z - front)) / (aft - front);
};

describe.each(Object.entries(PLANS))("floor plan of the %s", (_, plan) => {
    it("keeps the walkway clear of seats, cabinets, partitions and walls", () => {
        /** Half the width of a body, less a little tolerance for elbows. */
        const body = 0.15;
        const problems: string[] = [];
        for (const area of plan.areas) {
            for (const deck of plan.decks) {
                const shape = new DeckShape(deck, plan.fuselage, plan.stairs);
                for (let z = area.front; z <= area.aft; z += 0.05) {
                    if (Math.abs(height(area, z) - deck.floor) > 0.05) continue;
                    const reach = Math.max(-area.left, area.right) + body;
                    if (reach > shape.wall(z, deck.floor + 1.3)) problems.push(`wall at ${z}`);
                    for (const { left, right, front, aft } of obstacles(plan, deck)) {
                        const beside = z > front - 0.1 && z < aft + 0.1;
                        const across = area.right + body > left && area.left - body < right;
                        if (beside && across) {
                            problems.push(`${deck.name} x ${left}…${right} at ${z.toFixed(2)}`);
                        }
                    }
                }
            }
        }
        expect(problems.slice(0, 5)).toEqual([]);
    });

    it("keeps seats and cabinets apart from each other and inside the skin", () => {
        const problems: string[] = [];
        for (const deck of plan.decks) {
            const shape = new DeckShape(deck, plan.fuselage, plan.stairs);
            const blocks = obstacles(plan, deck);
            blocks.forEach((one, i) => {
                for (const other of blocks.slice(i + 1)) {
                    const across = one.left < other.right - 0.01 && other.left < one.right - 0.01;
                    const along = one.front < other.aft - 0.01 && other.front < one.aft - 0.01;
                    if (across && along) problems.push(JSON.stringify([deck.name, one, other]));
                }
            });
            for (const section of deck.sections) {
                for (const { x, z, label } of seatPlaces(deck, section)) {
                    const side = shape.wall(z, deck.floor + 1);
                    if (Math.abs(x) + 0.22 > side) problems.push(`${deck.name} ${label}`);
                }
            }
        }
        expect(problems.slice(0, 5)).toEqual([]);
    });

    it("connects every part of the floor with the flight deck", () => {
        const { areas, seat } = plan;
        const touches = (one: WalkArea, other: WalkArea) => {
            const front = Math.max(one.front, other.front);
            const aft = Math.min(one.aft, other.aft);
            const across = one.left <= other.right && other.left <= one.right;
            const near = (z: number) => Math.abs(height(one, z) - height(other, z)) < 0.2;
            return front <= aft && across && (near(front) || near(aft));
        };
        const start = areas.find(
            ({ left, right, front, aft }) =>
                seat.x >= left && seat.x <= right && seat.z >= front && seat.z <= aft
        );
        const reached = new Set([start!]);
        for (const area of reached) {
            for (const other of areas) if (touches(area, other)) reached.add(other);
        }
        expect(areas.filter((area) => !reached.has(area))).toEqual([]);
    });

    it("gives every seat its own number", () => {
        const labels = plan.decks.flatMap((deck) =>
            deck.sections.flatMap((section) => seatPlaces(deck, section).map(({ label }) => label))
        );
        expect(new Set(labels).size).toBe(labels.length);
    });
});

describe("walking through the cabins", () => {
    it("goes from the pilots' seats to the aft galley of the A320 and back", () => {
        const walker = new CabinWalker(cabinOf(A320_CABIN));
        expect(walker.placeName).toBe("驾驶舱");
        expect(walker.atSeat).toBe(true);
        walk(walker, 3, AFT, "KeyW");
        expect(walker.atSeat).toBe(false);
        walk(walker, 25, AFT, "KeyW");
        expect(walker.placeName).toBe("客舱后厨房");
        walk(walker, 25, 0, "KeyW");
        expect(walker.placeName).toBe("驾驶舱");
        expect(walker.atSeat).toBe(true);
    });

    it("finds the aisle again after stepping aside at the door", () => {
        const walker = new CabinWalker(cabinOf(A320_CABIN));
        walk(walker, 1.7, AFT, "KeyW");
        // Facing aft, D is towards the left side of the aircraft.
        walk(walker, 0.35, AFT, "KeyD");
        expect(walker.position.x).toBeLessThan(-0.3);
        walk(walker, 6, AFT, "KeyW");
        expect(walker.placeName).toMatch(/排$/);
    });

    it("takes the stairs of the 747 down to the main deck and up again", () => {
        const walker = new CabinWalker(cabinOf(B747_CABIN));
        walk(walker, 8, AFT, "KeyW");
        expect(walker.placeName).toMatch(/^上层第/);
        walk(walker, 5, AFT, "KeyW");
        expect(walker.position.y).toBeCloseTo(-0.25, 2);
        expect(walker.placeName).toMatch(/^主舱第/);
        walk(walker, 5, 0, "KeyW");
        expect(walker.position.y).toBeCloseTo(2.63, 2);
    });

    it("reaches both decks of the A380 from the flight deck", () => {
        const walker = new CabinWalker(cabinOf(A380_CABIN));
        walk(walker, 2.9, AFT, "KeyW");
        expect(walker.position.y).toBeCloseTo(-0.65, 2);
        expect(walker.placeName).toBe("主舱 1 号门");
        walk(walker, 4, AFT, "KeyW");
        expect(walker.position.y).toBeCloseTo(2.28, 2);
        expect(walker.placeName).toMatch(/^上层/);
    });
});

describe("crouching and passenger seats", () => {
    const inAisle = () => {
        const cabin = cabinOf(A320_CABIN);
        const walker = new CabinWalker(cabin);
        walk(walker, 6, AFT, "KeyW");
        walk(walker, 1, AFT);
        return { cabin, walker };
    };

    it("lowers the eyes and slows the captain down", () => {
        const { walker } = inAisle();
        const standing = walker.eye.y;
        walker.crouched = true;
        const before = walker.position.z;
        walk(walker, 1, AFT, "KeyW", "ShiftLeft");
        expect(standing - walker.eye.y).toBeGreaterThan(0.6);
        expect(walker.position.z - before).toBeLessThan(0.75);
        walker.crouched = false;
        walk(walker, 1, AFT);
        expect(walker.eye.y).toBeCloseTo(standing, 1);
    });

    it("offers the free seat in view, sits down and gets up at the same spot", () => {
        const { cabin, walker } = inAisle();
        const place = { ...walker.position };
        const [left, right] = [Math.PI / 2, -Math.PI / 2].map((yaw) =>
            walker.seatInView({ yaw, pitch: -0.4 })
        );
        for (const seat of [left, right]) if (seat) expect(cabin.freeSeats).toContain(seat);
        if (left) expect(left.x).toBeLessThan(0);
        if (right) expect(right.x).toBeGreaterThan(0);
        const seat = (left ?? right)!;
        walker.sitDown(seat);
        walk(walker, 1, 0, "KeyW");
        expect(walker.eye.x).toBeCloseTo(seat.x, 5);
        expect(walker.placeName).toBe(`${seat.label} 座位`);
        expect(walker.position).toEqual(place);
        walker.getUp();
        walk(walker, 1, 0);
        expect(walker.eye.x).toBeCloseTo(place.x, 5);
        walk(walker, 1, 0, "KeyW");
        expect(walker.position.z).toBeLessThan(place.z - 1);
    });

    it("looks further across the cabin for the window seat than for the aisle seat", () => {
        const cabin = cabinOf(A320_CABIN);
        const row = ["A", "C"].map((letter, i) => ({
            x: -1.445 + i * 0.94,
            y: 0.03,
            z: -9.75,
            label: `1${letter}`,
        }));
        const walker = new CabinWalker({ ...cabin, freeSeats: row });
        Object.assign(walker.position, { x: 0, y: 0.03, z: -9.75 });
        expect(walker.seatInView({ yaw: Math.PI / 2, pitch: -0.1 })?.label).toBe("1A");
        expect(walker.seatInView({ yaw: Math.PI / 2, pitch: -1.1 })?.label).toBe("1C");
        expect(walker.seatInView({ yaw: -Math.PI / 2, pitch: -0.4 })).toBeNull();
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
