import { describe, expect, it } from "vitest";
import { Rig } from "../autoflight/test-rig";
import { AIRCRAFT_ORDER, AIRCRAFT_SPECS } from "../core/aircraft-specs";
import type { AircraftId } from "../core/types";
import { HOME_AIRPORT } from "../world/layout";
import { Coach } from "./coach";
import { createCoachInput, readCoachInput } from "./coach-input";
import { isPoorSky } from "./decision";
import { decisionSpeed, drawFailure } from "./failures";
import { adjustLanding } from "./reports";
import { fly, OPTIONS, startSession, takeoffPilot } from "./scripted-flight";
import { assessLanding } from "./scoring";
import { runwayCoordinates } from "./runway";
import { buildScenario, menuScenarios } from "./scenarios";
import type { Session } from "./session";

const TRANSPORTS = ["kingair350", "a320", "b747"] as const;
// The glider has no engine to fail and no low visibility approach.
const POWERED = AIRCRAFT_ORDER.filter((id) => AIRCRAFT_SPECS[id].engineKind !== "none");

const seedFor = (aircraft: AircraftId, reject: boolean, engine = 0) => {
    const spec = AIRCRAFT_SPECS[aircraft];
    for (let seed = 1; ; seed++) {
        const plan = drawFailure(spec, seed);
        if (plan.reject === reject && plan.engine === engine) return seed;
    }
};

describe("failed engine", () => {
    it.each(POWERED)("%s: stops, cannot restart and recovers on reset", (id) => {
        const rig = new Rig(id).air({ altitude: 600 });
        rig.model.failEngine(0);
        rig.pilot.ignition = "start";
        rig.run(10);
        const engine = rig.state.engines[0];
        expect(engine.running || engine.cranking).toBe(false);
        expect(engine.fuelFlow).toBe(0);
        expect(engine.thrust).toBeLessThanOrEqual(1);
        if (id === "kingair350") expect(engine.revolutionsPerMinute).toBeLessThan(200);
        if (id === "c172") expect(engine.revolutionsPerMinute).toBeGreaterThan(400);
        rig.air({ altitude: 600 });
        expect(rig.state.engines[0].failed).toBe(false);
        expect(rig.state.engines[0].running).toBe(true);
    });

    it("has no reverse thrust", () => {
        const rig = new Rig("a320").ground();
        rig.model.failEngine(1);
        rig.pilot.reverseThrust = 1;
        rig.run(8);
        expect(rig.state.engines[1].reverser).toBe(0);
        expect(rig.state.engines[1].thrust).toBeLessThan(20);
    });
});

describe("autoflight with one engine out", () => {
    const cases = TRANSPORTS.flatMap((id) =>
        Array.from({ length: AIRCRAFT_SPECS[id].engineCount }, (_, engine) => [id, engine] as const)
    );

    it.each(cases)("%s holds heading and altitude without engine %i", (id, engine) => {
        const rig = new Rig(id).air({ altitude: 900 }).engage();
        rig.run(10);
        const altitude = rig.state.position.y;
        rig.model.failEngine(engine);
        rig.run(90, () => {
            expect(Math.abs(rig.state.heading - 90)).toBeLessThan(4);
            expect(Math.abs(rig.state.position.y - altitude)).toBeLessThan(15);
        });
        expect(Math.abs(rig.state.sideslip)).toBeLessThan(0.5);
    });

    it.each(["a320", "b747"] as const)("%s autolands on the remaining engines", (id) => {
        for (const engine of [0, AIRCRAFT_SPECS[id].engineCount - 1]) {
            const rig = new Rig(id);
            const air = rig.air.bind(rig);
            rig.air = (start) => {
                air(start);
                rig.model.failEngine(engine);
                return rig;
            };
            rig.autoland();
            const [touchdown] = rig.touchdowns;
            expect(rig.state.crashed).toBeNull();
            expect(touchdown.sinkRateFeetPerMinute).toBeLessThan(400);
            expect(Math.abs(touchdown.cross)).toBeLessThan(15);
            expect(Math.abs(rig.state.position.z)).toBeLessThan(10);
        }
    });

    it.each(TRANSPORTS)("%s goes around from 200 and 100 ft", (id) => {
        const spec = AIRCRAFT_SPECS[id];
        for (const feet of [200, 100]) {
            for (const failed of [false, true]) {
                const rig = new Rig(id).air({
                    along: -6000,
                    altitude: 6300 * Math.tan(Math.PI / 60),
                    speed: spec.speeds.final,
                    flaps: spec.flaps.landing,
                    gear: true,
                });
                if (failed) rig.model.failEngine(0);
                rig.engage();
                rig.autoflight.command({ kind: "armApproach" }, rig.state);
                while (rig.state.heightAboveGround > feet * 0.3048) rig.step();
                const start = rig.state.heightAboveGround;
                rig.autoflight.command({ kind: "goAround", altitude: 2000 }, rig.state);
                expect(rig.autoflight.goingAround).toBe(true);
                let lowest = start;
                rig.run(150, (time) => {
                    if (time > 4) rig.pilot.flapLever = time > 40 ? 0 : spec.flaps.takeoff;
                    if (time > 6) rig.pilot.gearDown = false;
                    lowest = Math.min(lowest, rig.state.heightAboveGround);
                });
                expect((start - lowest) / 0.3048).toBeLessThan(100);
                expect(rig.state.crashed).toBeNull();
                expect(rig.autoflight.state.autopilot).toBe(true);
                expect(rig.state.position.y / 0.3048).toBeGreaterThan(1900);
                expect(Math.abs(rig.state.heading - 90)).toBeLessThan(5);
            }
        }
    });
});

describe("engine failure on take-off", () => {
    it("draws both cases, clearly apart from the decision speed", () => {
        for (const id of POWERED) {
            const spec = AIRCRAFT_SPECS[id];
            const plans = Array.from({ length: 40 }, (_, seed) => drawFailure(spec, seed + 1));
            expect(new Set(plans.map((plan) => plan.reject)).size).toBe(2);
            expect(drawFailure(spec, 7)).toEqual(drawFailure(spec, 7));
            if (id === "c172") continue;
            for (const plan of plans) {
                expect(plan.engine).toBeLessThan(spec.engineCount);
                if (plan.reject) expect(plan.speed).toBeLessThanOrEqual(decisionSpeed(spec) - 10);
                else if (plan.speed) expect(plan.speed).toBeGreaterThan(decisionSpeed(spec) + 3);
            }
        }
    });

    it.each(POWERED)("%s: a rejected take-off stops on the runway", (id) => {
        const session = startSession("engineFailure", id, { seed: seedFor(id, true) });
        const report = fly(session, 120, takeoffPilot(session));
        expect(report?.title).toBe("中断起飞");
        expect(report?.score).toBeGreaterThan(80);
        const remaining = report!.rows.find(([name]) => name === "剩余跑道")![1];
        expect(remaining).toMatch(/米/);
        const { airport } = session.setup.departure;
        const travelled = Math.abs(session.state.position.x - airport.ends[0].threshold.x);
        expect(travelled).toBeLessThan(airport.runwayLength);
    });

    it.each(TRANSPORTS)("%s: a late failure is flown away", (id) => {
        for (const engine of [0, AIRCRAFT_SPECS[id].engineCount - 1]) {
            const session = startSession("engineFailure", id, {
                seed: seedFor(id, false, engine),
            });
            const report = fly(session, 200, takeoffPilot(session));
            expect(session.state.crashed).toBeNull();
            expect(report?.title).toBe("单发继续起飞");
            expect(report?.score, JSON.stringify(report?.rows)).toBeGreaterThan(75);
        }
    });

    it("c172 glides to a forced landing ahead", () => {
        const session = startSession("engineFailure", "c172", { seed: seedFor("c172", false) });
        fly(session, 200, takeoffPilot(session));
        expect(session.state.crashed).toBeNull();
        expect(session.tracker.landed).toBe(true);
        const card = session.landingCard()!;
        expect(card.title).toMatch(/迫降评分|落地评分/);
    });
});

describe("coach", () => {
    const callAt = (session: Session, until: () => boolean) => {
        const pilot = takeoffPilot(session);
        for (let i = 0; i < 6000 && !until(); i++) fly(session, 1 / 60, pilot);
        fly(session, 0.5, pilot);
        return session.coaching;
    };

    it("announces the failed engine and the rudder, then stop or go", () => {
        const stop = startSession("engineFailure", "a320", { seed: seedFor("a320", true, 1) });
        const rejected = callAt(stop, () => stop.incident.failure !== null);
        expect(rejected.warning).toBe("2 号发动机停车：蹬左舵（Q）保持方向");
        expect(rejected.message).toBe("中断起飞：收油门，踩刹车（空格），反推（Y）");
        const go = startSession("engineFailure", "a320", { seed: seedFor("a320", false, 0) });
        const flown = callAt(go, () => go.incident.failure !== null);
        expect(flown.warning).toBe("1 号发动机停车：蹬右舵（E）保持方向");
        const climbing = callAt(go, () => go.state.heightAboveGround > 30);
        expect(climbing.message).toMatch(/收起落架|直线爬升/);
    });

    it("keeps one engine out apart from all engines out", () => {
        const session = startSession("freeFlight", "a320");
        session.model.failEngine(0);
        fly(session, 5, () => null);
        const input = readCoachInput(createCoachInput(), session);
        expect(input.engineRunning).toBe(true);
        session.model.failEngine(1);
        fly(session, 5, () => null);
        readCoachInput(createCoachInput(), session);
        expect(new Coach(session.spec).update(createCoachInput()).message).toBeTruthy();
        expect(readCoachInput(createCoachInput(), session).engineRunning).toBe(false);
    });
});

describe("low visibility", () => {
    const seeds = () => {
        const found: Partial<Record<"visible" | "hidden", number>> = {};
        for (let seed = 1; !found.visible || !found.hidden; seed++) {
            const { sky } = buildScenario("lowVisibility", { ...OPTIONS, seed });
            found[sky.visibility > 1000 ? "visible" : "hidden"] ??= seed;
        }
        return found as Record<"visible" | "hidden", number>;
    };

    it("is on every menu and overrides the weather settings", () => {
        for (const id of POWERED) {
            expect(
                menuScenarios(id)
                    .slice(-2)
                    .map((each) => each.id)
            ).toEqual(["engineFailure", "lowVisibility"]);
        }
        const setup = buildScenario("lowVisibility", { ...OPTIONS, seed: seeds().hidden });
        expect(setup.sky.rain).toBeGreaterThan(0.6);
        expect(setup.sky.ceiling! - HOME_AIRPORT.elevation).toBeCloseTo(90 * 0.3048);
        expect(isPoorSky(setup.sky, HOME_AIRPORT.elevation)).toBe(true);
    });

    it.each(POWERED)("%s: calls the decision height in both cases", (id) => {
        for (const [kind, seed] of Object.entries(seeds())) {
            const session = startSession("lowVisibility", id, { seed });
            const spec = session.spec;
            const calls = new Set<string>();
            // Down the glide slope by the autopilot, or held on it for the Cessna.
            session.toggleAutopilot();
            if (spec.autoflight) session.command({ kind: "armApproach" });
            const state = session.state;
            let lowest = 9999;
            fly(session, 400, () => {
                calls.add(session.coaching.message);
                lowest = Math.min(lowest, state.heightAboveGround);
                if (spec.autoflight) return null;
                // Pitch for the glide slope, throttle for the speed.
                const { airport, end } = session.setup.target;
                const toAim = 300 - runwayCoordinates(end, state.position).along;
                const high = state.position.y - airport.elevation - toAim * Math.tan(Math.PI / 60);
                const pitch = Math.max(-7, Math.min(6, -2 - high * 0.3));
                return {
                    elevator: Math.max(-1, Math.min(1, (pitch - state.pitch) * 0.1)),
                    throttle: state.indicatedAirspeed > 70 ? 0.15 : 0.45,
                    aileron: -state.bank * 0.05,
                };
            });
            expect(lowest, [...calls].join(" | ") + lowest + session.state.crashed).toBeLessThan(5);
            expect(calls).toContain("接近决断高度：找跑道灯光");
            const expected = kind === "visible" ? "看见跑道，继续" : "看不见跑道，复飞：按 O";
            expect(calls, [...calls].join(" / ") + kind).toContain(expected);
            expect(session.incident.decision!.inSightAtDecision).toBe(kind === "visible");
        }
    });

    it("takes 30 points for landing without the runway in sight", () => {
        const report = assessLanding({
            runwayName: "测试",
            sinkRate: 100,
            speed: 55,
            centrelineOffset: 0,
            distancePastThreshold: 250,
            bounces: 0,
            crabAngle: 0,
            onRunway: true,
        });
        const context = { inSightAtDecision: false, enginesOut: false, glideSpeed: 68 };
        const blind = adjustLanding(report, context);
        expect(blind.score).toBe(report.score - 30);
        expect(blind.advice).toMatch(/复飞/);
        const seen = adjustLanding(report, { ...context, inSightAtDecision: true });
        const field = {
            ...report,
            onRunway: false,
            sinkRate: 300,
            centrelineOffset: 90,
            bounces: 0,
        };
        const forced = { inSightAtDecision: null, enginesOut: true, glideSpeed: 68 };
        expect(adjustLanding(field, forced).score).toBe(90);
        expect(adjustLanding({ ...field, sinkRate: 700 }, forced).score).toBe(50);
        expect(seen.score).toBe(report.score);
        expect(seen.advice).toMatch(/决断正确/);
    });

    it("reports a go-around", () => {
        const session = startSession("lowVisibility", "a320", { seed: seeds().hidden });
        session.toggleAutopilot();
        session.command({ kind: "armApproach" });
        let called = false;
        const report = fly(session, 500, () => {
            if (!called && session.coaching.message.startsWith("看不见跑道")) {
                called = true;
                session.goAround();
            }
            if (called) session.pilot.controls.flapLever = 20;
            if (called && session.state.verticalSpeed > 3) session.pilot.controls.gearDown = false;
            return null;
        });
        expect(report?.title).toBe("复飞");
        expect(report?.advice).toBe("决断正确：看不见跑道就复飞。");
        expect(report!.score).toBeGreaterThan(85);
    });
});
