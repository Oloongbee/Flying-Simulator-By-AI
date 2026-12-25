import { Vector3 } from "three";
import { describe, expect, it } from "vitest";
import {
    calibratedFromIndicated,
    densityAt,
    indicatedFromCalibrated,
    pressureAt,
    temperatureAt,
} from "./atmosphere";
import { createDefaultControls, FlightModel } from "./flight-model";
import { CALM, flatTerrain, Pilot, wrapDegrees } from "./test-pilot";
import { createWindField } from "./wind";

describe("atmosphere", () => {
    it("matches the standard atmosphere", () => {
        expect(densityAt(0)).toBeCloseTo(1.225, 3);
        expect(pressureAt(3048)).toBeCloseTo(69682, -2);
        expect(temperatureAt(3048)).toBeCloseTo(268.34, 1);
    });

    it("applies the handbook position error both ways", () => {
        expect(indicatedFromCalibrated(56, 0)).toBeCloseTo(50, 5);
        expect(calibratedFromIndicated(40, 30)).toBeCloseTo(50, 5);
        expect(calibratedFromIndicated(120, 0)).toBeCloseTo(117, 5);
        expect(indicatedFromCalibrated(0, 20)).toBe(0);
    });
});

describe("wind", () => {
    const at = new Vector3(100, 10, 100);

    it("is zero when calm and blows away from the reported direction", () => {
        expect(createWindField(CALM).sample(at, 10, 3, new Vector3()).length()).toBe(0);
        const east = createWindField({ ...CALM, windDirection: 90, windSpeed: 10 });
        const sample = east.sample(at, 10, 3, new Vector3());
        expect(sample.x).toBeLessThan(-4.5);
    });

    it("grows with height, veers right and is repeatable in turbulence", () => {
        const steady = createWindField({ ...CALM, windDirection: 360, windSpeed: 10 });
        const low = steady.sample(at, 2, 0, new Vector3());
        const high = steady.sample(at, 400, 0, new Vector3());
        expect(high.length()).toBeGreaterThan(low.length() * 1.3);
        expect(high.x).toBeLessThan(-0.5);
        const rough = createWindField({ ...CALM, turbulence: 1 });
        const first = rough.sample(at, 50, 7, new Vector3());
        expect(rough.sample(at, 50, 7, new Vector3()).equals(first)).toBe(true);
        expect(first.length()).toBeGreaterThan(0);
    });
});

describe("control sign conventions", () => {
    const fly = (change: (pilot: Pilot) => void) => {
        const pilot = new Pilot().air(90, { altitude: 600 });
        change(pilot);
        return pilot.run(1).state;
    };

    it("pulls the nose up with positive elevator", () => {
        const base = fly(() => {});
        expect(fly((p) => (p.controls.elevator = 0.3)).pitch).toBeGreaterThan(base.pitch + 3);
    });

    it("banks right with right yoke", () => {
        expect(fly((p) => (p.controls.aileron = 0.5)).bank).toBeGreaterThan(10);
    });

    it("yaws right with right pedal and pushes the ball left", () => {
        const state = fly((p) => (p.controls.rudder = 0.6));
        expect(wrapDegrees(state.heading - 90)).toBeGreaterThan(3);
        expect(state.sideslip).toBeLessThan(-2);
        expect(state.lateralAcceleration).toBeLessThan(0);
    });

    it("turns left in a left bank", () => {
        const pilot = new Pilot().air(90);
        pilot.run(10, () => {
            pilot.holdBank(-20);
            pilot.holdAltitude(300);
        });
        expect(pilot.state.turnRate).toBeLessThan(-3);
        expect(wrapDegrees(pilot.state.heading - 90)).toBeLessThan(-25);
    });

    it("rolls left and weathervanes right with positive sideslip", () => {
        const pilot = new Pilot().air(90);
        // Add a velocity component to the right (heading east, right is south).
        pilot.state.velocity.z += 8;
        pilot.run(0.5);
        expect(pilot.state.bank).toBeLessThan(-1);
        expect(wrapDegrees(pilot.state.heading - 90)).toBeGreaterThan(1);
    });

    it("steers right on the ground with right pedal", () => {
        const pilot = new Pilot().ground();
        pilot.controls.throttle = 0.4;
        pilot.controls.rudder = 0.5;
        pilot.run(6);
        expect(wrapDegrees(pilot.state.heading - 90)).toBeGreaterThan(10);
    });

    it("turns right with more right brake", () => {
        const pilot = new Pilot().ground();
        pilot.controls.throttle = 0.45;
        pilot.controls.brakeRight = 0.4;
        pilot.run(6);
        expect(wrapDegrees(pilot.state.heading - 90)).toBeGreaterThan(10);
    });
});

describe("robustness", () => {
    it("stays finite when dropped with no airspeed", () => {
        const pilot = new Pilot().air(0, { altitude: 1000, throttle: 0 });
        pilot.state.velocity.set(0, 0, 0);
        pilot.run(5);
        const { position, angularVelocity, indicatedAirspeed, angleOfAttack } = pilot.state;
        for (const value of [
            position.y,
            angularVelocity.length(),
            indicatedAirspeed,
            angleOfAttack,
        ]) {
            expect(Number.isFinite(value)).toBe(true);
        }
    });

    it("caps the catch-up time of a long frame", () => {
        const pilot = new Pilot().ground();
        pilot.model.step(pilot.controls, 5);
        expect(pilot.state.time).toBeCloseTo(0.1, 2);
    });

    it("cranks, fires and idles from cold", () => {
        const pilot = new Pilot().ground(new Vector3(), 90, false);
        pilot.controls.parkingBrake = true;
        pilot.controls.ignition = "start";
        pilot.controls.throttle = 0.05;
        pilot.run(3);
        expect(pilot.state.engine.running).toBe(true);
        pilot.controls.ignition = "both";
        pilot.controls.throttle = 0;
        pilot.run(8);
        expect(pilot.state.engine.revolutionsPerMinute).toBeGreaterThan(600);
        pilot.controls.mixture = 0;
        pilot.run(8);
        expect(pilot.state.engine.running).toBe(false);
        expect(pilot.state.engine.revolutionsPerMinute).toBeLessThan(50);
    });
});

describe("crashes and touchdown", () => {
    const drop = (sinkFeetPerMinute: number, bank = 0) => {
        const pilot = new Pilot().air(65, { altitude: 4, flaps: 30, throttle: 0 });
        pilot.state.orientation.setFromAxisAngle(new Vector3(0, 1, 0), -Math.PI / 2);
        pilot.state.orientation.multiply(
            pilot.state.orientation.clone().setFromAxisAngle(new Vector3(0, 0, -1), bank)
        );
        pilot.state.position.y = bank ? 2.2 : 1.6;
        pilot.state.velocity.set(30, -sinkFeetPerMinute * 0.00508, 0);
        let sink = 0;
        pilot.model.onTouchdown = (event) => (sink ||= event.sinkRateFeetPerMinute);
        pilot.run(1);
        return { state: pilot.state, model: pilot.model, sink };
    };

    it("reports the sink rate of a firm landing without crashing", () => {
        const { state, sink } = drop(400);
        expect(sink).toBeGreaterThan(300);
        expect(sink).toBeLessThan(600);
        expect(state.crashed).toBeNull();
    });

    it("breaks on a very hard landing and freezes", () => {
        const { state, model } = drop(1400);
        expect(state.crashed).not.toBeNull();
        const time = state.time;
        model.step(createDefaultControls(), 0.1);
        expect(state.time).toBe(time);
    });

    it("strikes a wing tip in a steep bank", () => {
        expect(drop(200, 0.5).state.crashed).toBe("wingStrike");
    });

    it("ditches in water", () => {
        const pilot = new Pilot(flatTerrain(0, "water")).air(65, { altitude: 3, throttle: 0 });
        pilot.run(10);
        expect(pilot.state.crashed).toBe("water");
    });

    it("breaks up when overstressed unless protected", () => {
        const pull = (allowStructuralFailure: boolean) => {
            const model = new FlightModel(flatTerrain(), createWindField(CALM), {
                allowStructuralFailure,
            });
            const pilot = new Pilot();
            model.resetInAir({
                position: new Vector3(0, 1000, 0),
                heading: 0,
                airspeedKnots: 155,
                engineRunning: true,
                flaps: 0,
                throttle: 1,
            });
            pilot.controls.elevator = 1;
            for (let frame = 0; frame < 90; frame++) model.step(pilot.controls, 1 / 60);
            return model.state.crashed;
        };
        expect(pull(true)).toBe("overstress");
        expect(pull(false)).toBeNull();
    });
});
