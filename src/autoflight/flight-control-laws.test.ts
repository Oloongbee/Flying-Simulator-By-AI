import { describe, expect, it } from "vitest";
import { Rig } from "./test-rig";

const report = (text: string) => process.env.AUTOFLIGHT_REPORT && console.log(text);
const fixed = (value: number) => value.toFixed(1);

describe("A320 normal law", () => {
    it.each([0, 10, 35])("never stalls with full back stick, flaps %i", (flaps) => {
        const rig = new Rig("a320").air({ speed: flaps ? 170 : 220, flaps, altitude: 1500 });
        rig.pilot.throttle = 0;
        rig.pilot.elevator = 1;
        let alpha = 0;
        let load = 0;
        let pitch = 0;
        rig.run(60, () => {
            alpha = Math.max(alpha, rig.state.angleOfAttack);
            load = Math.max(load, rig.state.loadFactor);
            pitch = Math.max(pitch, rig.state.pitch);
            expect(rig.state.stalled).toBe(false);
        });
        report(
            `a320 flaps ${flaps}: alpha ${fixed(alpha)} load ${fixed(load)} pitch ${fixed(pitch)}`
        );
        expect(load).toBeLessThan(flaps ? 2.15 : 2.65);
        expect(pitch).toBeLessThan(32);
        expect(rig.state.crashed).toBeNull();
    });

    it("holds 67° of bank with full side stick and returns to 33°", () => {
        const rig = new Rig("a320").air({ speed: 250, altitude: 1500 });
        rig.pilot.aileron = 1;
        rig.pilot.throttle = 1;
        rig.run(10);
        report(`a320 full stick bank ${fixed(rig.state.bank)}`);
        expect(Math.abs(rig.state.bank - 67)).toBeLessThan(2);
        rig.pilot.aileron = 0;
        rig.run(12);
        expect(Math.abs(rig.state.bank - 33)).toBeLessThan(2);
    });

    it.each([1 / 60, 1 / 30])("keeps the path and bank for a minute (frame %f)", (delta) => {
        const rig = new Rig("a320").air({ speed: 230 });
        rig.delta = delta;
        rig.pilot.aileron = 1;
        rig.run(1.3);
        rig.pilot.aileron = 0;
        rig.run(2);
        const bank = rig.state.bank;
        const altitude = rig.state.altitude;
        rig.run(60);
        report(
            `a320 hold: bank ${fixed(bank)} to ${fixed(rig.state.bank)}, ` +
                `altitude ${fixed(rig.state.altitude - altitude)} m`
        );
        expect(bank).toBeGreaterThan(10);
        expect(Math.abs(rig.state.bank - bank)).toBeLessThan(2);
        expect(Math.abs(rig.state.altitude - altitude)).toBeLessThan(30);
    });

    it("rotates at about 3°/s with half back stick without a tail strike", () => {
        const rig = new Rig("a320").ground();
        const { spec, state, pilot } = rig;
        pilot.flapLever = spec.flaps.takeoff;
        rig.run(12);
        pilot.throttle = 1;
        rig.run(60, () => {
            if (state.indicatedAirspeed < spec.speeds.rotate) return;
            pilot.elevator = state.pitch < 11 ? 0.5 : 0;
        });
        expect(state.crashed).toBeNull();
        expect(state.onGround).toBe(false);
        expect(state.verticalSpeed).toBeGreaterThan(1000);
        expect(state.pitch).toBeLessThan(25);

        const again = new Rig("a320").ground();
        again.pilot.flapLever = spec.flaps.takeoff;
        again.run(12);
        again.pilot.throttle = 1;
        let start = 0;
        let end = 0;
        again.run(45, () => {
            if (again.state.indicatedAirspeed < spec.speeds.rotate) return;
            again.pilot.elevator = 0.5;
            if (!start && again.state.pitch > 2) start = again.state.time;
            if (!end && again.state.pitch > 8) end = again.state.time;
        });
        report(`a320 rotation ${fixed(6 / (end - start))} deg/s`);
        expect(6 / (end - start)).toBeGreaterThan(2);
        expect(6 / (end - start)).toBeLessThan(4.5);
        expect(again.state.crashed).toBeNull();
    });
});

describe.each(["kingair350", "b747"] as const)("%s augmentation", (id) => {
    it("damps the Dutch roll after a rudder kick", () => {
        const swing = (augmented: boolean) => {
            const rig = new Rig(id).air();
            const kick = () => {
                if (augmented) return rig.step();
                rig.model.step(rig.pilot, rig.delta);
            };
            for (let time = 0; time < 1.5; time += rig.delta) {
                rig.pilot.rudder = 0.6;
                kick();
            }
            rig.pilot.rudder = 0;
            let worst = 0;
            for (let time = 0; time < 14; time += rig.delta) {
                kick();
                if (time > 5) worst = Math.max(worst, Math.abs(rig.state.sideslip));
            }
            return worst;
        };
        const free = swing(false);
        const damped = swing(true);
        report(`${id} dutch roll: ${fixed(free)}° free, ${fixed(damped)}° damped`);
        expect(damped).toBeLessThan(free * 0.6);
        expect(damped).toBeLessThan(1);
    });
});
