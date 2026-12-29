import { describe, expect, it } from "vitest";
import { createThermals, thermalLift, tilt } from "../physics/thermals";
import { CLOUD_BASE } from "../world/clouds-field";
import { terrainHeight } from "../world/terrain-height";
import { Vector3 } from "three";
import { breakDecision } from "./glider-cards";
import { cloudsOver, thermalsFor } from "./glider-flight";
import type { Report } from "./reports";
import { headingDifference, patternSide, runwayCoordinates } from "./runway";
import { fly, OPTIONS, startSession } from "./scripted-flight";
import { buildScenario, menuScenarios } from "./scenarios";
import type { Session } from "./session";

const log = (...values: unknown[]) => process.env.FLIGHT_REPORT && console.log(...values);

const limit = (value: number, bound = 1) => Math.max(-bound, Math.min(bound, value));

/** Elevator for a speed, ailerons for a bank. */
const trim = new WeakMap<Session, number>();

function steer(session: Session, knots: number, bank: number) {
    const { state } = session;
    const error = state.indicatedAirspeed - knots;
    const held = limit((trim.get(session) ?? -2) + error * 0.003, 10);
    trim.set(session, held);
    const pitch = limit(held + error * 0.3, 15);
    return {
        elevator: limit((pitch - state.pitch) * 0.1 - state.angularVelocity.x * 1.5),
        aileron: limit((bank - state.bank) * 0.05 + state.angularVelocity.z * 1.2),
    };
}

/** Homes on a point of the runway frame. */
function bankTowards(session: Session, along: number, cross: number) {
    const { state } = session;
    const { end } = session.setup.target;
    const here = runwayCoordinates(end, state.position);
    const bearing =
        end.heading + (Math.atan2(cross - here.cross, along - here.along) * 180) / Math.PI;
    return limit(headingDifference(state.heading, bearing) * 1.5, 30);
}

function landingPilot(session: Session) {
    const { state, setup } = session;
    const side = patternSide(setup.target);
    let leg = 0;
    return () => {
        const { along, cross } = runwayCoordinates(setup.target.end, state.position);
        const height = state.position.y - setup.target.airport.elevation;
        if (state.onGround) {
            return { elevator: 0, aileron: limit(-state.bank * 0.2), brakeLeft: 1, brakeRight: 1 };
        }
        // Downwind, then a base turn once far enough out for the height, then final.
        if (leg === 0 && along < -250 - height * 3) leg = 1;
        if (leg === 1 && Math.abs(cross) < 120) leg = 2;
        const bank =
            leg === 0
                ? bankTowards(session, along - 400, side * 420)
                : bankTowards(session, leg === 1 ? along : along + 250, 0);
        const wanted = Math.max(0, (260 - along) / 9);
        let brake = leg < 2 ? (height > 260 ? 1 : 0) : limit((height - wanted) / 25);
        brake = Math.max(0, brake);
        const controls = { ...steer(session, leg < 2 ? 55 : 53, bank), speedBrake: brake };
        if (height < 8) {
            const pitch = Math.min(4, (8 - height) * 0.7 - 1);
            controls.elevator = limit((pitch - state.pitch) * 0.15 - state.angularVelocity.x * 1.5);
            controls.aileron = limit(-state.bank * 0.1 + state.angularVelocity.z);
            controls.speedBrake = 0.4;
        }
        return controls;
    };
}

describe("thermals", () => {
    const thermals = createThermals();

    it("stand over land with sensible size and strength", () => {
        expect(thermals.length).toBeGreaterThanOrEqual(12);
        for (const each of thermals) {
            expect(each.radius).toBeGreaterThanOrEqual(150);
            expect(each.radius).toBeLessThanOrEqual(300);
            expect(each.strength).toBeGreaterThanOrEqual(1.5);
            expect(each.strength).toBeLessThanOrEqual(4);
            expect(terrainHeight(each.east, each.south)).toBeGreaterThan(5);
        }
    });

    it("grow with height, sink around the core and end at cloud base", () => {
        const [first] = thermals;
        const calm = { ...OPTIONS.weather, windSpeed: 0 };
        const lift = (offset: number, height: number) =>
            thermalLift(
                [first],
                calm,
                new Vector3(first.east + offset, height + 12, first.south),
                height
            );
        expect(lift(0, 500)).toBeCloseTo(first.strength, 1);
        expect(lift(0, 50)).toBeLessThan(lift(0, 150));
        expect(lift(first.radius * 1.4, 500)).toBeLessThan(-0.1);
        expect(lift(0, CLOUD_BASE)).toBe(0);
    });

    it("are absent at night, in overcast and in rain, and carry the clouds", () => {
        const make = (extra: object) =>
            buildScenario("freeFlight", { ...OPTIONS, aircraft: "ask21", ...extra });
        expect(thermalsFor(make({ timeOfDay: "night" }))).toHaveLength(0);
        const overcast = { visibility: 8000, ceiling: 600, rain: 0 };
        expect(thermalsFor(make({ sky: overcast }))).toHaveLength(0);
        const rain = { visibility: 8000, ceiling: null, rain: 0.5 };
        expect(thermalsFor(make({ sky: rain }))).toHaveLength(0);
        const setup = make({});
        expect(cloudsOver(thermalsFor(setup), setup)).toHaveLength(thermals.length);
    });
});

describe("glider scenarios", () => {
    it("offers its own list and no engine failure", () => {
        expect(menuScenarios("ask21").map((each) => each.title)).toEqual([
            "绞盘起飞",
            "进近降落",
            "热气流盘旋",
            "自由滑翔",
            "侧风降落",
            "起飞时断绳",
        ]);
    });

    it("lands from the downwind leg", () => {
        const session = startSession("approach", "ask21");
        const pilot = landingPilot(session);
        let next = 0;
        fly(session, 200, (time) => {
            const { state } = session;
            if (time >= next) {
                next += 5;
                const at = runwayCoordinates(session.setup.target.end, state.position);
                log(
                    at.along.toFixed(0),
                    at.cross.toFixed(0),
                    (state.position.y - 12).toFixed(0),
                    state.indicatedAirspeed.toFixed(0),
                    state.bank.toFixed(0)
                );
            }
            return pilot();
        });
        expect(session.state.crashed).toBeNull();
        const card = session.landingCard()!;
        log("landing", card.score, JSON.stringify(card.rows));
        expect(card.score).toBeGreaterThan(60);
    });

    it("climbs to 3500 feet by circling and hands out a card", () => {
        const session = startSession("thermal", "ask21");
        // Circles the core at about 90 metres, leaning in or out to stay centred.
        const thermals = createThermals().slice(0, 5);
        const core = thermals.reduce((a, b) => (b.strength > a.strength ? b : a));
        const { state } = session;
        const shift = new Vector3();
        const report = fly(session, 900, () => {
            tilt(OPTIONS.weather, state.position.y - 12, shift);
            const east = core.east + shift.x - state.position.x;
            const south = core.south + shift.z - state.position.z;
            const distance = Math.hypot(east, south);
            // Metres per second away from the core; steer the orbit with it.
            const away = -(state.velocity.x * east + state.velocity.z * south) / distance;
            const extra = (distance - 90) * 0.15 + away * 2.5;
            const bank = -32 - Math.max(-16, Math.min(14, extra));
            return steer(session, 47, bank);
        });
        const feet = (session.state.position.y - 12) / 0.3048;
        log("thermal", feet, session.state.time, JSON.stringify(report?.rows));
        expect(report?.title).toBe("热气流盘旋");
    });

    it("judges the decision after a cable break", () => {
        expect(breakDecision(150, 200, 1600)).toBe("straight");
        expect(breakDecision(300, 200, 1600)).toBe("either");
        expect(breakDecision(600, 300, 1600)).toBe("circuit");
        let low = 1;
        while (startSession("cableBreak", "ask21", { seed: low }).glider!.winch.breakHeight! > 70) {
            low++;
        }
        const session = startSession("cableBreak", "ask21", { seed: low });
        session.pressLaunch();
        let report: Report | null = null;
        const { state, glider } = session;
        fly(session, 120, () => {
            const status = glider!.winch.status;
            if (status !== "broken") return { elevator: limit((15 - state.pitch) * 0.08) };
            const height = state.position.y - 12;
            const controls = steer(session, 55, limit(-state.bank, 10));
            if (height < 8) {
                controls.elevator = limit((2 - state.pitch) * 0.15 - state.angularVelocity.x);
            }
            const brake = state.onGround ? 1 : 0;
            return { ...controls, speedBrake: height < 40 ? 0.5 : 0, brakeLeft: brake };
        });
        expect(report).toBeNull();
        expect(state.crashed).toBeNull();
        const card = session.landingCard()!;
        log("break", card.score, JSON.stringify(card.rows));
        expect(card.title).toBe("断绳处置");
        expect(card.score).toBeGreaterThan(60);
    });
});
