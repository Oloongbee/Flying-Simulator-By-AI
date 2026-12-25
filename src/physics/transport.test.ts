/** Performance targets of docs/design.md 10.2 for the three transports. */
import { describe, expect, it } from "vitest";
import { TransportPilot } from "./transport-pilot";

/** Speeds are in knots, distances in metres. `height` ends the take-off distance. */
const CASES = [
    {
        id: "a320",
        mass: 64000,
        takeoffMass: 77000,
        landingMass: 64000,
        clean: 148,
        landing: 108,
        takeoff: 2100,
        height: 10.7,
        landingRoll: 1450,
        climbSpeed: 250,
        climb: [2800, 6500],
        maximumSpeed: 350,
        approach: [50, 60],
    },
    {
        id: "b747",
        mass: 250000,
        takeoffMass: 390000,
        landingMass: 250000,
        clean: 165,
        landing: 116,
        takeoff: 3000,
        height: 10.7,
        landingRoll: 1950,
        climbSpeed: 250,
        climb: [3000, 6500],
        maximumSpeed: 365,
        approach: [50, 68],
    },
    {
        id: "kingair350",
        mass: 6804,
        takeoffMass: 6804,
        landingMass: 6804,
        clean: 96,
        landing: 81,
        takeoff: 1000,
        height: 15.2,
        landingRoll: 820,
        climbSpeed: 130,
        climb: [2300, 3100],
        maximumSpeed: 250,
        approach: null,
    },
] as const;

const within = (value: number, target: number, fraction = 0.15) => {
    expect(value).toBeGreaterThan(target * (1 - fraction));
    expect(value).toBeLessThan(target * (1 + fraction));
};

describe.each(CASES)("$id performance", (data) => {
    const make = (mass: number = data.mass) => new TransportPilot(data.id, mass);

    it("stalls at the target speeds with the warning ahead of the stall", () => {
        const flaps = make().spec.flaps.landing;
        const speeds = [
            { measured: make().stall(0, false), target: data.clean },
            { measured: make().stall(flaps, true), target: data.landing },
        ];
        for (const { measured, target } of speeds) {
            expect(Math.abs(measured.stall - target)).toBeLessThan(5);
            expect(measured.warning / measured.stall).toBeGreaterThan(1.03);
            expect(measured.warning / measured.stall).toBeLessThan(1.11);
        }
    });

    it("takes off and lands within the target distances", () => {
        const departing = make(data.takeoffMass);
        within(departing.takeoff(data.height).distance, data.takeoff);
        expect(departing.state.crashed).toBeNull();
        const arriving = make(data.landingMass);
        const result = arriving.landing();
        expect(arriving.state.crashed).toBeNull();
        expect(arriving.state.groundSpeed).toBeLessThan(1);
        expect(result.sink).toBeLessThan(arriving.spec.touchdown.hard);
        within(result.distance, data.landingRoll);
    });

    it("climbs and reaches its maximum speed at sea level", () => {
        const pilot = make().air(data.climbSpeed, { altitude: 50 });
        pilot.controls.throttle = 1;
        pilot.run(40, () => {
            pilot.holdSpeedWithPitch(data.climbSpeed);
            pilot.holdHeading();
        });
        expect(pilot.state.verticalSpeed).toBeGreaterThan(data.climb[0]);
        expect(pilot.state.verticalSpeed).toBeLessThan(data.climb[1]);
        const throttle = pilot.model.levelThrottle(data.maximumSpeed, 0, 0, false, 0);
        expect(throttle).toBeLessThan(0.99);
    });

    it("stays trimmed hands-off for 60 s in cruise, pattern and on final", () => {
        const spec = make().spec;
        const conditions = [
            { speed: spec.speeds.cruise, flaps: 0, gear: false, path: 0 },
            { speed: spec.speeds.pattern, flaps: spec.flaps.pattern, gear: false, path: 0 },
            { speed: spec.speeds.final, flaps: spec.flaps.landing, gear: true, path: -3 },
        ];
        for (const { speed, ...options } of conditions) {
            const pilot = make(spec.typicalMass).air(speed, { ...options, altitude: 900 });
            expect(Math.abs(pilot.controls.elevatorTrim)).toBeLessThan(0.6);
            if (data.approach && options.path < 0) {
                expect(pilot.state.engine.lowSpool).toBeGreaterThan(data.approach[0]);
                expect(pilot.state.engine.lowSpool).toBeLessThan(data.approach[1]);
            }
            const start = pilot.state.indicatedAirspeed;
            const sink = pilot.state.verticalSpeed;
            pilot.run(60);
            expect(Math.abs(pilot.state.indicatedAirspeed - start)).toBeLessThan(3);
            expect(Math.abs(pilot.state.verticalSpeed - sink)).toBeLessThan(100);
            expect(Math.abs(pilot.state.bank)).toBeLessThan(8);
        }
    });
});
