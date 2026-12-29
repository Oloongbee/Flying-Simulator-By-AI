import { describe, expect, it } from "vitest";
import { AIRCRAFT_ORDER, AIRCRAFT_SPECS } from "../core/aircraft-specs";
import { CalloutTracker } from "../audio/callouts";
import { KeyRepeat } from "../input/key-repeat";
import { Pilot } from "../input/pilot";
import { createDefaultControls } from "../physics/flight-model";
import { flapSpeedLimit, stepDetent } from "./aircraft-profile";
import { Coach, type CoachInput } from "./coach";
import { buildScenario, scenariosFor, type ScenarioOptions } from "./scenarios";

const options: ScenarioOptions = {
    difficulty: "standard",
    timeOfDay: "noon",
    weather: { windDirection: 100, windSpeed: 5, gustSpeed: 7, turbulence: 0.1 },
};

describe("flap schedule", () => {
    it("steps through the detents of each aircraft and stops at the ends", () => {
        const { a320 } = AIRCRAFT_SPECS;
        expect(stepDetent(a320, 0, 1)).toBe(10);
        expect(stepDetent(a320, 35, 1)).toBe(35);
        expect(stepDetent(a320, 0, -1)).toBe(0);
        expect(stepDetent(AIRCRAFT_SPECS.c172, 10, 1)).toBe(20);
    });

    it("limits speed by the detent being travelled to", () => {
        const { b747 } = AIRCRAFT_SPECS;
        expect(flapSpeedLimit(b747, 0)).toBeNull();
        expect(flapSpeedLimit(b747, 20)).toBe(230);
        expect(flapSpeedLimit(b747, 22)).toBe(205);
    });

    it("arms the spoilers on the ground and cycles them in the air", () => {
        const pilot = new Pilot(createDefaultControls(), AIRCRAFT_SPECS.a320);
        pilot.cycleSpeedBrake(true);
        expect(pilot.controls.spoilersArmed).toBe(true);
        pilot.controls.spoilersArmed = false;
        pilot.controls.gearDown = false;
        pilot.cycleSpeedBrake(false);
        expect(pilot.controls.speedBrake).toBe(0.5);
        pilot.cycleSpeedBrake(false);
        pilot.cycleSpeedBrake(false);
        expect(pilot.controls.speedBrake).toBe(0);
    });
});

describe("scenario availability", () => {
    it("offers autoland to jets only", () => {
        const has = (id: (typeof AIRCRAFT_ORDER)[number]) =>
            scenariosFor(id).some((scenario) => scenario.id === "autoland");
        expect(has("f16")).toBe(true);
        const airliners = AIRCRAFT_ORDER.filter((id) => id !== "f16" && has(id));
        expect(airliners).toEqual(["a320", "b747", "a380"]);
        expect(scenariosFor("c172")).toHaveLength(8);
    });

    it("starts every combination at the right airport and height", () => {
        for (const aircraft of AIRCRAFT_ORDER) {
            const spec = AIRCRAFT_SPECS[aircraft];
            for (const scenario of scenariosFor(aircraft)) {
                const setup = buildScenario(scenario.id, { ...options, aircraft });
                const { start, departure, target } = setup;
                const jet = spec.engineKind === "turbofan";
                if (jet) expect(departure.airport.id).toBe("harbor");
                expect(departure.airport.runwayLength).toBeGreaterThanOrEqual(spec.minimumRunway);
                expect(target.airport.runwayLength).toBeGreaterThanOrEqual(spec.minimumRunway);
                const { center, elevation } = departure.airport;
                const distance = Math.hypot(
                    start.position.x - center.x,
                    start.position.z - center.z
                );
                expect(distance).toBeLessThan(30000);
                const height = start.position.y - elevation;
                if (start.kind === "ground") expect(Math.abs(height)).toBeLessThan(0.01);
                else expect(height).toBeGreaterThan(250);
                if (scenario.id === "autoland" && start.kind === "air") {
                    expect(height).toBeCloseTo(914.4, 0);
                    expect(distance).toBeGreaterThan(20000);
                }
            }
        }
        const transfer = buildScenario("transfer", { ...options, aircraft: "kingair350" });
        expect(transfer.target.airport.id).toBe("valley");
    });
});

const jetOnRunway: CoachInput = {
    indicatedAirspeed: 0,
    heightFeet: 0,
    fieldHeightFeet: 0,
    verticalSpeed: 0,
    bank: 0,
    heading: 90,
    onGround: true,
    engineRunning: true,
    revolutionsPerMinute: 0,
    stallWarning: 0,
    fuelTotal: 4000,
    flapAngle: 10,
    flapLever: 10,
    throttle: 0,
    mixture: 1,
    parkingBrake: true,
    battery: true,
    electricsOn: true,
    groundSpeed: 0,
    along: 25,
    cross: 0,
    runwayHeading: 90,
    runwayLength: 3800,
    runwayWidth: 60,
    patternSide: -1,
    distance: 0,
    bearing: 90,
    gearDown: true,
};

describe("jet coach", () => {
    it("walks through a circuit with gear and flap calls in order", () => {
        const coach = new Coach(AIRCRAFT_SPECS.a320);
        coach.reset("pattern", false);
        const inputs: Partial<CoachInput>[] = [
            {},
            { throttle: 1, groundSpeed: 80, indicatedAirspeed: 100, parkingBrake: false },
            { onGround: false, heightFeet: 100, fieldHeightFeet: 100, verticalSpeed: 1800 },
            { onGround: false, heightFeet: 1000, fieldHeightFeet: 1000, gearDown: false },
            { onGround: false, heading: 270, along: 800, cross: -6000, gearDown: false },
            { onGround: false, heading: 180, along: -13000, cross: -5000, gearDown: false },
            { onGround: false, along: -12000, heightFeet: 1500, gearDown: false },
            { onGround: false, along: 100, heightFeet: 30 },
            { groundSpeed: 100, indicatedAirspeed: 110 },
        ];
        const outputs = inputs.map((values) => coach.update({ ...jetOnRunway, ...values }));
        expect(outputs.map((output) => output.phase)).toEqual([
            "lineUp",
            "takeoffRoll",
            "climb",
            "crosswind",
            "downwind",
            "base",
            "final",
            "flare",
            "rollout",
        ]);
        expect(outputs[2].message).toContain("收起落架");
        expect(outputs[6].message).toContain("放起落架");
        expect(outputs[8].message).toContain("反推");
    });

    it("judges a stable approach at 500 feet and warns about the gear", () => {
        const coach = new Coach(AIRCRAFT_SPECS.a320);
        coach.reset("approach", true);
        const stable = {
            ...jetOnRunway,
            onGround: false,
            heightFeet: 450,
            along: -2500,
            flapAngle: 35,
            flapLever: 35,
            indicatedAirspeed: 138,
            verticalSpeed: -700,
            spoilersArmed: true,
        };
        expect(coach.update(stable).message).toContain("进近稳定");
        const gearUp = coach.update({ ...stable, gearDown: false });
        expect(gearUp.message).toContain("复飞");
        expect(gearUp.warning).toContain("起落架");
    });
});

describe("held keys and callouts", () => {
    it("repeats and accelerates", () => {
        const repeat = new KeyRepeat();
        const fired: boolean[] = [];
        for (let i = 0; i < 180; i++) {
            repeat.update(1 / 60, new Set(["Equal"]), (_code, fast) => fired.push(fast));
        }
        expect(fired.length).toBeGreaterThan(15);
        expect(fired[0]).toBe(false);
        expect(fired[fired.length - 1]).toBe(true);
    });

    it("calls heights while descending and retard above idle", () => {
        const tracker = new CalloutTracker();
        tracker.reset(520);
        expect(tracker.update(495, -700, 0.4)?.speech).toBe("五百");
        expect(tracker.update(490, -700, 0.4)).toBeNull();
        tracker.reset(22);
        expect(tracker.update(19, -300, 0.4)?.text).toBe("收油门");
    });
});
