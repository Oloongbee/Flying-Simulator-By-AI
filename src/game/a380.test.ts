/** Airbus A380: performance, autoflight, engine failures and room at the harbor stand. */
import { describe, expect, it } from "vitest";
import { Rig } from "../autoflight/test-rig";
import { AIRCRAFT_SPECS } from "../core/aircraft-specs";
import { TransportPilot } from "../physics/transport-pilot";
import { buildIslandSite } from "../world/harbor/buildings";
import { ISLANDS } from "../world/harbor/plan";
import { HARBOR_AIRPORT } from "../world/layout";
import { ObstacleGrid } from "../world/scenery/obstacles";
import { drawFailure } from "./failures";
import { fly, startSession, takeoffPilot } from "./scripted-flight";

const spec = AIRCRAFT_SPECS.a380;
const pilotAt = (mass = spec.typicalMass) => new TransportPilot("a380", mass);
const WIND = { windDirection: 180, windSpeed: 12, gustSpeed: 12, turbulence: 0.25 };

const seedFor = (reject: boolean, engine: number) => {
    for (let seed = 1; ; seed++) {
        const plan = drawFailure(spec, seed);
        if (plan.reject === reject && plan.engine === engine) return seed;
    }
};

describe("a380 performance", () => {
    it("stalls at the expected speeds with a warning first", () => {
        for (const [flaps, gear, target] of [
            [0, false, 148],
            [33, true, 104],
        ] as const) {
            const { warning, stall } = pilotAt().stall(flaps, gear);
            expect(Math.abs(stall - target)).toBeLessThan(5);
            expect(warning / stall).toBeGreaterThan(1.03);
            expect(warning / stall).toBeLessThan(1.11);
        }
    });

    it("takes off and lands within the target distances", () => {
        const departing = pilotAt();
        const { distance } = departing.takeoff(10.7);
        expect(distance).toBeGreaterThan(1600);
        expect(distance).toBeLessThan(2100);
        const heavy = pilotAt(spec.maximumMass);
        expect(heavy.takeoff(10.7).distance).toBeLessThan(HARBOR_AIRPORT.runwayLength);
        expect(heavy.state.crashed).toBeNull();
        const arriving = pilotAt();
        const result = arriving.landing();
        expect(arriving.state.crashed).toBeNull();
        expect(arriving.state.groundSpeed).toBeLessThan(1);
        expect(result.sink).toBeLessThan(spec.touchdown.hard);
        expect(result.distance).toBeLessThan(1800);
    });

    it("stays trimmed hands-off in cruise, pattern and on final", () => {
        for (const [speed, flaps, gear, path] of [
            [250, 0, false, 0],
            [spec.speeds.pattern, spec.flaps.pattern, false, 0],
            [spec.speeds.final, spec.flaps.landing, true, -3],
        ] as const) {
            const pilot = pilotAt().air(speed, { flaps, gear, path, altitude: 900 });
            const start = pilot.state.indicatedAirspeed;
            pilot.run(60);
            expect(Math.abs(pilot.state.indicatedAirspeed - start)).toBeLessThan(3);
            expect(Math.abs(pilot.state.bank)).toBeLessThan(8);
        }
    });

    it("rolls slowly and stops rolling without oscillating", () => {
        for (const speed of [139, 250]) {
            const gear = speed < 200;
            const rig = new Rig("a380").air({ speed, flaps: gear ? 33 : 0, gear });
            let peak = 0;
            rig.pilot.aileron = 1;
            rig.run(3, () => (peak = Math.max(peak, Math.abs(rig.state.angularVelocity.z))));
            expect((peak * 180) / Math.PI).toBeGreaterThan(8);
            expect((peak * 180) / Math.PI).toBeLessThan(15.5);
            rig.pilot.aileron = 0;
            const released = rig.state.bank;
            rig.run(8);
            expect(Math.abs(rig.state.bank - released)).toBeLessThan(10);
            expect(Math.abs(rig.state.angularVelocity.z)).toBeLessThan(0.01);
        }
    });

    it("reverses thrust on the inner engines only", () => {
        const rig = new Rig("a380").ground();
        rig.pilot.reverseThrust = 1;
        rig.run(10);
        expect(rig.state.engines.map((engine) => engine.reverser)).toEqual([0, 1, 1, 0]);
        expect(rig.state.engines[0].thrust).toBeGreaterThan(0);
        expect(rig.state.engines[1].thrust).toBeLessThan(0);
    });
});

describe("a380 autoflight", () => {
    it("turns, captures an altitude and holds the speed", () => {
        const rig = new Rig("a380").air().engage();
        const { state, autoflight } = rig;
        rig.run(5);
        autoflight.command({ kind: "changeHeading", delta: 180 }, state);
        rig.run(130);
        expect(Math.abs(state.heading - 270)).toBeLessThan(1);
        autoflight.command({ kind: "changeAltitude", delta: 1000 }, state);
        rig.run(90);
        const target = autoflight.state.targetAltitude * 0.3048;
        expect(Math.abs(state.altitude - target)).toBeLessThan(5);
        expect(Math.abs(state.indicatedAirspeed - autoflight.state.targetSpeed)).toBeLessThan(3);
    });

    it.each([
        ["calm air", undefined],
        ["a crosswind", WIND],
    ])("lands by itself and stops in %s", (_, weather) => {
        const rig = new Rig("a380", weather);
        const { bounced } = rig.autoland();
        const [touchdown] = rig.touchdowns;
        expect(rig.state.crashed).toBeNull();
        expect(bounced).toBe(false);
        expect(touchdown.sinkRateFeetPerMinute).toBeLessThan(350);
        expect(touchdown.along).toBeGreaterThan(250);
        expect(touchdown.along).toBeLessThan(750);
        expect(Math.abs(rig.state.position.z)).toBeLessThan(8);
        expect(rig.state.position.x).toBeLessThan(2600);
        expect(rig.state.groundSpeed).toBeLessThan(2);
    });

    it.each([0, 1])("holds and autolands without engine %i", (engine) => {
        const rig = new Rig("a380").air({ altitude: 900 }).engage();
        rig.run(10);
        const altitude = rig.state.position.y;
        rig.model.failEngine(engine);
        rig.run(90);
        expect(Math.abs(rig.state.heading - 90)).toBeLessThan(4);
        expect(Math.abs(rig.state.position.y - altitude)).toBeLessThan(15);
        const approach = new Rig("a380");
        const air = approach.air.bind(approach);
        approach.air = (start) => {
            air(start);
            approach.model.failEngine(engine);
            return approach;
        };
        approach.autoland();
        expect(approach.state.crashed).toBeNull();
        expect(approach.touchdowns[0].sinkRateFeetPerMinute).toBeLessThan(400);
        expect(Math.abs(approach.state.position.z)).toBeLessThan(10);
    });

    it("goes around from 100 ft with and without an outer engine", () => {
        for (const failed of [false, true]) {
            const rig = new Rig("a380").air({
                along: -6000,
                altitude: 6300 * Math.tan(Math.PI / 60),
                speed: spec.speeds.final,
                flaps: spec.flaps.landing,
                gear: true,
            });
            if (failed) rig.model.failEngine(0);
            rig.engage();
            rig.autoflight.command({ kind: "armApproach" }, rig.state);
            while (rig.state.heightAboveGround > 30) rig.step();
            const start = rig.state.heightAboveGround;
            rig.autoflight.command({ kind: "goAround", altitude: 2000 }, rig.state);
            let lowest = start;
            rig.run(150, (time) => {
                if (time > 4) rig.pilot.flapLever = time > 40 ? 0 : spec.flaps.takeoff;
                if (time > 6) rig.pilot.gearDown = false;
                lowest = Math.min(lowest, rig.state.heightAboveGround);
            });
            expect((start - lowest) / 0.3048).toBeLessThan(100);
            expect(rig.state.crashed).toBeNull();
            expect(rig.state.position.y / 0.3048).toBeGreaterThan(1900);
        }
    });
});

describe("a380 engine failure on take-off", () => {
    it.each([0, 1, 3])("stops on the runway after losing engine %i", (engine) => {
        const session = startSession("engineFailure", "a380", { seed: seedFor(true, engine) });
        const report = fly(session, 140, takeoffPilot(session));
        expect(report?.title).toBe("中断起飞");
        expect(report?.score, JSON.stringify(report?.rows)).toBeGreaterThan(75);
        expect(session.state.crashed).toBeNull();
    });

    it.each([0, 1, 3])("flies away after losing engine %i late", (engine) => {
        const session = startSession("engineFailure", "a380", { seed: seedFor(false, engine) });
        const report = fly(session, 200, takeoffPilot(session));
        expect(session.state.crashed).toBeNull();
        expect(report?.title).toBe("单发继续起飞");
        expect(report?.score, JSON.stringify(report?.rows)).toBeGreaterThan(75);
    });
});

describe("a380 at the harbor stand", () => {
    const obstacles = new ObstacleGrid();
    buildIslandSite().addObstacles(ISLANDS[0], obstacles);

    /** Plan outline: span, then from the nose to the tail, sampled up to the fin height. */
    const clear = (east: number, south: number) => {
        const { elevation } = HARBOR_AIRPORT;
        for (let up = 0.5; up <= 24; up += 1) {
            if (obstacles.contains(east, elevation + up, south)) return false;
        }
        return true;
    };

    it("has no obstacle around the stand or on the way out to the taxiway", () => {
        const { position, heading } = HARBOR_AIRPORT.parking;
        expect(heading).toBe(0);
        // Half span plus a 5 m margin, from 5 m behind the tail to the parallel taxiway.
        for (let x = -45; x <= 45; x += 1) {
            for (let z = position.z + 43; z >= position.z - 260; z -= 1) {
                expect(clear(position.x + x, z), `x ${x} z ${z - position.z}`).toBe(true);
            }
        }
    });

    it("can taxi along the parallel taxiway and the end link to the runway", () => {
        const { center } = HARBOR_AIRPORT;
        const end = -(HARBOR_AIRPORT.runwayLength / 2 - 20);
        for (let u = end - 45; u <= HARBOR_AIRPORT.parking.position.x - center.x; u += 2) {
            for (let v = 155; v <= 245; v += 1)
                expect(clear(center.x + u, center.z + v)).toBe(true);
        }
        for (let v = 0; v <= 200; v += 2) {
            for (let x = -45; x <= 45; x += 1) {
                expect(clear(center.x + end + x, center.z + v)).toBe(true);
            }
        }
    });
});
