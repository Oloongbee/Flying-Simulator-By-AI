/** Engines, systems, ground handling and robustness of the transports. */
import { describe, expect, it } from "vitest";
import { AIRCRAFT_SPECS } from "../core/aircraft-specs";
import { createDefaultControls, FlightModel } from "./flight-model";
import { CALM, flatTerrain } from "./test-pilot";
import { TransportPilot } from "./transport-pilot";
import { createWindField } from "./wind";

const IDS = ["kingair350", "a320", "b747"] as const;

describe.each(IDS)("%s systems", (id) => {
    const spec = AIRCRAFT_SPECS[id];

    it("reports one engine state per engine", () => {
        const { state } = new TransportPilot(id).ground();
        expect(state.engines).toHaveLength(spec.engineCount);
        expect(state.engine).toBe(state.engines[0]);
    });

    it("rests without drifting or jitter", () => {
        const pilot = new TransportPilot(id).ground();
        pilot.controls.parkingBrake = true;
        pilot.run(10);
        const before = pilot.state.position.clone();
        pilot.run(10);
        expect(pilot.state.position.distanceTo(before)).toBeLessThan(0.01);
        expect(pilot.state.angularVelocity.length()).toBeLessThan(0.001);
        expect(Math.abs(pilot.state.pitch)).toBeLessThan(1);
        expect(pilot.state.wheels.every((wheel) => wheel.onGround)).toBe(true);
        expect(pilot.state.crashed).toBeNull();
    });

    it("spools up like a turbine and reverses only on the ground at idle", () => {
        const pilot = new TransportPilot(id).ground();
        pilot.controls.parkingBrake = true;
        pilot.run(3);
        const thrust: number[] = [];
        pilot.controls.throttle = 1;
        pilot.run(12, () => thrust.push(pilot.state.engine.thrust));
        const full = thrust[thrust.length - 1];
        const seconds = thrust.findIndex((value) => value > 0.95 * full) / 60;
        const [least, most] = spec.engineKind === "turbofan" ? [5.5, 8.5] : [1.5, 3.2];
        expect(seconds).toBeGreaterThan(least);
        expect(seconds).toBeLessThan(most);
        pilot.controls.throttle = 0;
        pilot.controls.reverseThrust = 1;
        pilot.run(8);
        expect(pilot.state.engine.reverser).toBe(1);
        expect(pilot.state.engine.thrust).toBeLessThan(-0.2 * full);

        const flying = new TransportPilot(id).air(spec.speeds.pattern);
        flying.controls.throttle = 0;
        flying.controls.reverseThrust = 1;
        flying.run(3);
        expect(flying.state.engine.reverser).toBe(0);
    });

    it("starts from cold with the ignition held and shuts down again", () => {
        const pilot = new TransportPilot(id).ground(false);
        pilot.controls.ignition = "start";
        pilot.run(9);
        pilot.controls.ignition = "both";
        pilot.run(22);
        expect(pilot.state.engine.highSpool).toBeGreaterThan(58);
        expect(pilot.state.engines.every((engine) => engine.running)).toBe(true);
        expect(pilot.state.engine.fuelFlow).toBeGreaterThan(20);
        pilot.controls.mixture = 0;
        pilot.run(2);
        expect(pilot.state.engines.some((engine) => engine.running)).toBe(false);
        expect(pilot.state.engine.fuelFlow).toBe(0);
    });

    it("moves gear and flaps at a realistic rate and spoilers follow the lever", () => {
        const pilot = new TransportPilot(id).air(150, { altitude: 2000 });
        pilot.controls.gearDown = true;
        pilot.controls.flapLever = spec.flaps.landing;
        pilot.run(3);
        expect(pilot.state.gearPosition).toBeGreaterThan(0.2);
        expect(pilot.state.gearPosition).toBeLessThan(0.7);
        expect(pilot.state.flapAngle).toBeLessThan(spec.flaps.landing);
        pilot.controls.speedBrake = 1;
        pilot.run(27);
        expect(pilot.state.gearPosition).toBe(1);
        expect(pilot.state.flapAngle).toBe(spec.flaps.landing);
        expect(pilot.state.spoilerPosition).toBe(1);
    });

    it("turns around on a 60 m runway at walking speed", () => {
        const pilot = new TransportPilot(id).ground();
        pilot.controls.rudder = 1;
        let north = 0;
        let south = 0;
        for (let time = 0; time < 90 && pilot.state.heading < 268; time += 1 / 60) {
            pilot.controls.throttle = pilot.state.groundSpeed < 3 ? 0.3 : 0;
            pilot.step();
            north = Math.min(north, pilot.state.position.z);
            south = Math.max(south, pilot.state.position.z);
        }
        expect(pilot.state.heading).toBeGreaterThan(265);
        expect(south - north).toBeLessThan(45);
    });

    it("has a Dutch roll that dies away on its own", () => {
        const pilot = new TransportPilot(id).air(spec.speeds.cruise, { altitude: 3000 });
        pilot.run(2, () => (pilot.controls.rudder = 0.5));
        pilot.controls.rudder = 0;
        let early = 0;
        let late = 0;
        pilot.run(30, (time) => {
            const slip = Math.abs(pilot.state.sideslip);
            if (time < 8) early = Math.max(early, slip);
            if (time > 22) late = Math.max(late, slip);
        });
        expect(early).toBeGreaterThan(1);
        expect(late).toBeLessThan(early * 0.5);
    });

    it("survives a gentle gear-up landing", () => {
        const pilot = new TransportPilot(id).air(spec.speeds.final, {
            altitude: 14,
            flaps: spec.flaps.landing,
            path: -1,
        });
        pilot.run(30, () => {
            const { position, onGround } = pilot.state;
            if (position.y < 10) pilot.controls.throttle = 0;
            pilot.holdVerticalSpeed(onGround ? 0 : position.y > 9 ? -2 : -0.8);
            pilot.holdHeading();
        });
        expect(pilot.state.wheels.some((wheel) => wheel.onGround)).toBe(false);
        expect(pilot.state.crashed).toBeNull();
        expect(pilot.state.groundSpeed).toBeLessThan(spec.speeds.final / 2);
    });

    it("stays finite and bounded under violent random inputs", () => {
        const model = new FlightModel(flatTerrain(), createWindField(CALM), {
            aircraft: id,
            allowStructuralFailure: false,
        });
        const position = model.state.position.clone().set(0, 6000, 0);
        model.resetInAir({
            position,
            heading: 0,
            airspeedKnots: spec.speeds.pattern,
            engineRunning: true,
            flaps: 0,
            throttle: 0.5,
        });
        const controls = createDefaultControls();
        controls.parkingBrake = false;
        let seed = 7;
        const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
        for (let frame = 0; frame < 1200; frame++) {
            if (frame % 30 === 0) {
                controls.elevator = random() * 2 - 1;
                controls.aileron = random() * 2 - 1;
                controls.rudder = random() * 2 - 1;
                controls.throttle = random();
                controls.speedBrake = random();
                controls.gearDown = random() > 0.5;
                controls.flapLever = random() > 0.5 ? spec.flaps.landing : 0;
            }
            model.step(controls, 1 / 60);
        }
        const { state } = model;
        const values = [
            ...state.position.toArray(),
            ...state.velocity.toArray(),
            ...state.angularVelocity.toArray(),
            ...state.orientation.toArray(),
            state.indicatedAirspeed,
            state.loadFactor,
            state.engine.thrust,
        ];
        expect(values.every(Number.isFinite)).toBe(true);
        expect(state.velocity.length()).toBeLessThan(400);
    });

    it("finds a throttle for level flight and for a descent", () => {
        const pilot = new TransportPilot(id);
        const level = pilot.model.levelThrottle(spec.speeds.pattern, 600, 0, false, 0);
        const descent = pilot.model.levelThrottle(spec.speeds.pattern, 600, 0, false, -3);
        expect(level).toBeGreaterThan(descent);
        expect(level).toBeGreaterThan(0.1);
        expect(level).toBeLessThan(0.9);
    });
});
