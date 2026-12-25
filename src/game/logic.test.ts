import { Vector3 } from "three";
import { describe, expect, it } from "vitest";
import type { TouchdownEvent } from "../core/types";
import { HOME_AIRPORT } from "../world/layout";
import { Coach, warningFor, type CoachInput } from "./coach";
import { createNavigationState, glidePathPoint, updateNavigation } from "./navigation";
import { endIntoWind, patternSide, pointOnRunway, runwayCoordinates } from "./runway";
import { assessLanding, LandingTracker } from "./scoring";

const target = { airport: HOME_AIRPORT, end: HOME_AIRPORT.ends[0] };

describe("runway geometry", () => {
    it("round-trips runway coordinates", () => {
        const point = pointOnRunway(target.end, -500, 40, 100);
        const { along, cross } = runwayCoordinates(target.end, point);
        expect(along).toBeCloseTo(-500);
        expect(cross).toBeCloseTo(40);
    });

    it("picks the end into the wind and keeps the pattern north", () => {
        expect(endIntoWind(HOME_AIRPORT, 280, 10).designator).toBe("27");
        expect(endIntoWind(HOME_AIRPORT, 80, 10).designator).toBe("09");
        expect(patternSide(target)).toBe(-1);
        expect(patternSide({ airport: HOME_AIRPORT, end: HOME_AIRPORT.ends[1] })).toBe(1);
    });
});

describe("navigation", () => {
    it("centres both needles on the glide path", () => {
        const state = updateNavigation(
            createNavigationState(),
            target,
            glidePathPoint(target, 3000)
        );
        expect(state.localizerDeflection).toBeCloseTo(0);
        expect(state.glideSlopeDeflection).toBeCloseTo(0);
        expect(state.localizerValid && state.glideSlopeValid).toBe(true);
    });

    it("points toward the centreline and the glide slope", () => {
        // South of the runway 09 extended centreline is to the right of it, and low.
        const position = pointOnRunway(target.end, -2000, 200, 40);
        const state = updateNavigation(createNavigationState(), target, position);
        expect(state.localizerDeflection).toBeLessThan(0);
        expect(state.glideSlopeDeflection).toBeGreaterThan(0);
    });
});

const base: CoachInput = {
    indicatedAirspeed: 0,
    heightFeet: 0,
    fieldHeightFeet: 0,
    verticalSpeed: 0,
    bank: 0,
    heading: 90,
    onGround: true,
    engineRunning: true,
    revolutionsPerMinute: 700,
    stallWarning: 0,
    fuelTotal: 40,
    flapAngle: 10,
    throttle: 0,
    mixture: 1,
    parkingBrake: true,
    battery: true,
    electricsOn: true,
    groundSpeed: 0,
    along: 25,
    cross: 0,
    runwayHeading: 90,
    runwayLength: 1600,
    runwayWidth: 30,
    patternSide: -1,
    distance: 0,
    bearing: 90,
};
const airborne = (values: Partial<CoachInput>) => ({ ...base, onGround: false, ...values });

describe("coach", () => {
    it("walks through a circuit", () => {
        const coach = new Coach();
        coach.reset("pattern", false);
        expect(coach.update(base).phase).toBe("lineUp");
        const rolling = { ...base, throttle: 1, groundSpeed: 40, indicatedAirspeed: 55 };
        expect(coach.update(rolling).phase).toBe("takeoffRoll");
        const phases = [
            airborne({ heightFeet: 50, fieldHeightFeet: 50 }),
            airborne({ heightFeet: 600, fieldHeightFeet: 600 }),
            airborne({ heading: 270, along: 800, cross: -1200, fieldHeightFeet: 900 }),
            airborne({ heading: 180, along: -1400, cross: -900, heightFeet: 700 }),
            airborne({ heading: 90, along: -1800, cross: 0, fieldHeightFeet: 500 }),
            airborne({ heading: 90, along: 50, heightFeet: 15 }),
            { ...base, groundSpeed: 40, indicatedAirspeed: 45, parkingBrake: false },
        ].map((input) => coach.update(input).phase);
        expect(phases).toEqual([
            "climb",
            "crosswind",
            "downwind",
            "base",
            "final",
            "flare",
            "rollout",
        ]);
    });

    it("asks for a go-around when unstable", () => {
        const coach = new Coach();
        coach.reset("approach", true);
        const input = airborne({ heightFeet: 150, along: -500, indicatedAirspeed: 90 });
        expect(coach.update(input).message).toContain("复飞");
    });

    it("guides a cold start and warns about hazards", () => {
        const coach = new Coach();
        coach.reset("coldStart", false);
        const cold = { ...base, engineRunning: false, battery: false };
        expect(coach.update(cold).message).toContain("主电池");
        expect(warningFor(airborne({ stallWarning: 1 }))).toContain("失速");
        expect(warningFor({ ...base, throttle: 0.6 })).toContain("停机刹车");
    });
});

describe("landing score", () => {
    const good = {
        runwayName: "test",
        sinkRate: 100,
        speed: 52,
        centrelineOffset: 1,
        distancePastThreshold: 280,
        bounces: 0,
        crabAngle: 1,
        onRunway: true,
    };

    it("grades a smooth landing above a hard bouncing one", () => {
        expect(assessLanding(good).grade).toBe("优秀");
        const hard = assessLanding({ ...good, sinkRate: 700, bounces: 2 });
        expect(hard.score).toBeLessThan(55);
        expect(hard.advice).toContain("接地太重");
    });

    it("records the first contact and counts bounces", () => {
        const tracker = new LandingTracker();
        const event: TouchdownEvent = {
            time: 10,
            position: pointOnRunway(target.end, 300, 3, 0, new Vector3()),
            sinkRateFeetPerMinute: 200,
            indicatedAirspeed: 55,
            pitch: 5,
            bank: 0,
            heading: 91,
            crabAngle: 1,
        };
        tracker.touchdown(event, target);
        expect(tracker.landed).toBe(false);
        tracker.observe(20);
        tracker.touchdown(event, target);
        tracker.touchdown({ ...event, time: 12 }, target);
        const report = tracker.report()!;
        expect(report.bounces).toBe(1);
        expect(report.distancePastThreshold).toBeCloseTo(300);
        expect(report.onRunway).toBe(true);
    });
});
