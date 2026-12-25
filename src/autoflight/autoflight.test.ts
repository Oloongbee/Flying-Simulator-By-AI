import { describe, expect, it } from "vitest";
import { Rig } from "./test-rig";

const WEATHER = { windDirection: 180, windSpeed: 12, gustSpeed: 12, turbulence: 0.25 };
const ROUGH = { windDirection: 150, windSpeed: 10, gustSpeed: 18, turbulence: 0.6 };
const report = (text: string) => process.env.AUTOFLIGHT_REPORT && console.log(text);
const fixed = (value: number) => value.toFixed(1);

describe.each(["kingair350", "a320", "b747"] as const)("%s autoflight", (id) => {
    it("turns 180°, captures an altitude and holds the speed", () => {
        const rig = new Rig(id).air().engage();
        const { state, autoflight } = rig;
        const speed = autoflight.state.targetSpeed;
        rig.run(5);
        autoflight.command({ kind: "changeHeading", delta: 180 }, state);
        let bank = 0;
        rig.run(120, () => (bank = Math.max(bank, Math.abs(state.bank))));
        expect(bank).toBeLessThan(27);
        expect(Math.abs(state.heading - 270)).toBeLessThan(1);
        expect(Math.abs(state.indicatedAirspeed - speed)).toBeLessThan(3);

        autoflight.command({ kind: "changeAltitude", delta: 1000 }, state);
        const target = autoflight.state.targetAltitude * 0.3048;
        let over = -Infinity;
        rig.run(80, () => (over = Math.max(over, (state.altitude - target) / 0.3048)));
        expect(over).toBeLessThan(60);
        expect(Math.abs(state.altitude - target)).toBeLessThan(4);
        expect(autoflight.state.verticalMode).toBe("altitude");

        rig.pilot.gearDown = true;
        rig.pilot.flapLever = rig.spec.flaps.base;
        autoflight.command({ kind: "changeSpeed", delta: rig.spec.speeds.base - speed }, state);
        rig.run(70);
        expect(Math.abs(state.indicatedAirspeed - rig.spec.speeds.base)).toBeLessThan(3);
        report(`${id}: heading ${fixed(state.heading)} bank ${fixed(bank)} over ${fixed(over)} ft`);
    });

    it.each([
        ["calm air", undefined],
        ["crosswind", WEATHER],
    ])("lands by itself in %s", (name, weather) => {
        const rig = new Rig(id, weather);
        const { worstAt200, bounced } = rig.autoland();
        const touch = rig.touchdowns[0];
        report(
            `${id} ${name}: ${fixed(touch.sinkRateFeetPerMinute)} fpm at ${fixed(touch.along)} m, ` +
                `lateral ${fixed(touch.cross)} m, path at 200 ft ${fixed(worstAt200)} ft, ` +
                `stopped at ${fixed(rig.state.position.x)} m`
        );
        expect(rig.state.crashed).toBeNull();
        expect(bounced).toBe(false);
        expect(touch.sinkRateFeetPerMinute).toBeGreaterThan(100);
        expect(touch.sinkRateFeetPerMinute).toBeLessThan(350);
        expect(touch.along).toBeGreaterThan(250);
        expect(touch.along).toBeLessThan(750);
        expect(Math.abs(touch.cross)).toBeLessThan(8);
        expect(Math.abs(rig.state.position.z)).toBeLessThan(8);
        expect(worstAt200).toBeLessThan(20);
        expect(rig.state.groundSpeed).toBeLessThan(2);
        expect(rig.state.position.x).toBeLessThan(3800);
        expect(rig.autoflight.state.autopilot).toBe(false);
    });

    it("meets the glide slope from above and still lands", () => {
        const rig = new Rig(id);
        // The glide slope is about 800 m high here.
        rig.autoland({ along: -15000, cross: 600, altitude: 950, heading: 80 });
        const touch = rig.touchdowns[0];
        expect(rig.state.crashed).toBeNull();
        expect(touch.sinkRateFeetPerMinute).toBeLessThan(350);
        expect(touch.along).toBeGreaterThan(250);
        expect(touch.along).toBeLessThan(750);
    });

    it("stays smooth in rough air with long frames", () => {
        const rig = new Rig(id, ROUGH).air().engage();
        rig.delta = 0.1;
        let travel = 0;
        let previous = 0;
        let worst = 0;
        rig.run(60, (time) => {
            if (time > 5) travel += Math.abs(rig.surface.elevator - previous);
            previous = rig.surface.elevator;
            worst = Math.max(worst, Math.abs(rig.state.altitude - 900));
        });
        report(`${id} rough: travel ${fixed(travel / 55)}/s altitude ${fixed(worst)} m`);
        expect(travel / 55).toBeLessThan(0.25);
        expect(worst).toBeLessThan(30);
        expect(Math.abs(rig.state.bank)).toBeLessThan(8);
    });

    it("refuses on the ground and engages without a bump", () => {
        const parked = new Rig(id).ground().engage();
        expect(parked.autoflight.state.autopilot).toBe(false);
        expect(parked.autoflight.state.autothrottle).toBe(false);
        const rig = new Rig(id).air().run(3);
        const before = { ...rig.surface };
        const load = rig.state.loadFactor;
        rig.engage().run(FRAMES);
        expect(Math.abs(rig.surface.elevator - before.elevator)).toBeLessThan(0.08);
        rig.run(2, () => expect(Math.abs(rig.state.loadFactor - load)).toBeLessThan(0.15));
    });
});

const FRAMES = 1 / 30;

describe("c172", () => {
    it("has no automation and passes the controls through", () => {
        const rig = new Rig("c172").air({ speed: 90 }).engage();
        expect(rig.autoflight.state.available).toBe(false);
        expect(rig.autoflight.state.autopilot).toBe(false);
        Object.assign(rig.pilot, { elevator: 0.3, aileron: -0.4, rudder: 0.2 });
        rig.run(1);
        expect(rig.surface).toEqual(rig.pilot);
    });
});
