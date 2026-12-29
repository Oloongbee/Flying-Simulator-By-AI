import { Vector3 } from "three";
import { describe, expect, it } from "vitest";
import { Rig } from "./test-rig";

const air = (speed: number, altitude: number, gear = false) =>
    new Rig("f16").air({ speed, altitude, gear });

describe("F-16 performance", () => {
    it("takes off with the afterburner", () => {
        const rig = new Rig("f16").ground();
        rig.pilot.throttle = 1;
        let liftSpeed = 0;
        let liftRun = 0;
        rig.run(25, () => {
            const { state } = rig;
            const rotating = state.indicatedAirspeed > 133 && state.heightAboveGround < 15;
            rig.pilot.elevator = rotating ? 0.8 : 0;
            if (!liftSpeed && state.heightAboveGround > 0.5) {
                liftSpeed = state.indicatedAirspeed;
                liftRun = state.position.x;
            }
            if (state.heightAboveGround > 10) rig.pilot.gearDown = false;
        });
        expect(rig.state.crashed).toBeNull();
        expect(liftSpeed).toBeGreaterThan(145);
        expect(liftSpeed).toBeLessThan(175);
        expect(liftRun).toBeGreaterThan(330);
        expect(liftRun).toBeLessThan(650);
        // Full reheat lasts at least six minutes.
        const gallons = rig.state.fuelLeft + rig.state.fuelRight;
        expect(gallons / (rig.state.engine.fuelFlow / 3600)).toBeGreaterThan(360);
    });

    it("is supersonic only with the afterburner and climbs hard", () => {
        const speeds = [0.85, 1].map((throttle) => {
            const rig = air(450, 100);
            rig.pilot.throttle = throttle;
            return rig.run(90).state.mach;
        });
        expect(speeds[0]).toBeGreaterThan(0.85);
        expect(speeds[0]).toBeLessThan(1);
        expect(speeds[1]).toBeGreaterThan(1.02);
        expect(speeds[1]).toBeLessThan(1.22);
        const rig = air(450, 300);
        rig.pilot.throttle = 1;
        const energy = () => rig.state.altitude + rig.state.velocity.lengthSq() / 19.61;
        rig.run(6);
        const before = energy();
        rig.run(2);
        expect((energy() - before) / 2).toBeGreaterThan(180);
    });

    it("approaches at 11 to 13 degrees", () => {
        const { state } = air(148, 300, true).run(5);
        expect(state.angleOfAttack).toBeGreaterThan(10.5);
        expect(state.angleOfAttack).toBeLessThan(13.5);
    });
});

describe("F-16 control laws", () => {
    it("stays on its wheels with full pedal at any speed on the runway", () => {
        for (const speed of [12, 40, 80, 125]) {
            const rig = new Rig("f16").ground();
            rig.pilot.throttle = 1;
            rig.pilot.parkingBrake = false;
            rig.run(12, () => {
                const fast = rig.state.indicatedAirspeed > speed;
                if (fast) rig.pilot.throttle = 0;
                if (rig.pilot.throttle === 0) rig.pilot.rudder = -1;
                expect(Math.abs(rig.state.bank)).toBeLessThan(6);
            });
            expect(rig.state.crashed).toBeNull();
            const turned = ((rig.state.heading - 90 + 540) % 360) - 180;
            expect(turned).toBeLessThan(-2);
        }
    });

    it("pulls close to nine g at 450 knots and no more", () => {
        const rig = air(450, 1500);
        rig.pilot.throttle = 1;
        let load = 0;
        let alpha = 0;
        rig.run(4, () => {
            rig.pilot.elevator = 1;
            load = Math.max(load, rig.state.loadFactor);
            alpha = Math.max(alpha, rig.state.angleOfAttack);
        });
        expect(load).toBeGreaterThan(7.8);
        expect(load).toBeLessThan(9.5);
        expect(alpha).toBeLessThan(25.5);
        expect(rig.state.crashed).toBeNull();
    });

    it("limits the angle of attack when slow", () => {
        const rig = air(150, 3000);
        let alpha = 0;
        rig.run(6, () => {
            rig.pilot.elevator = 1;
            alpha = Math.max(alpha, rig.state.angleOfAttack);
        });
        expect(alpha).toBeLessThan(26.5);
        expect(rig.state.stalled).toBe(false);
    });

    it("holds the flight path hands off", () => {
        const { state } = air(400, 1500).run(30);
        expect(Math.abs(state.position.y - 1500)).toBeLessThan(20);
        expect(Math.abs(state.bank)).toBeLessThan(2);
    });

    it("answers a short tap gently", () => {
        const rig = air(450, 1500);
        let peak = 0;
        rig.run(2, (time) => {
            rig.pilot.elevator = time < 0.3 ? 0.9 * time : 0;
            peak = Math.max(peak, rig.state.loadFactor);
        });
        expect(peak).toBeLessThan(1.5);
    });

    it("rolls a full circle back to wings level", () => {
        const rig = air(400, 1500);
        let turned = 0;
        let fastest = 0;
        rig.run(6, () => {
            const rate = (-rig.state.angularVelocity.z * 180) / Math.PI;
            fastest = Math.max(fastest, rate);
            turned += rate * rig.delta;
            rig.pilot.aileron = turned > 330 || rig.pilot.aileron === 0.001 ? 0.001 : 1;
        });
        expect(fastest).toBeGreaterThan(200);
        expect(fastest).toBeLessThan(270);
        expect(turned).toBeGreaterThan(340);
        expect(Math.abs(rig.state.bank)).toBeLessThan(5);
    });

    it.each([0.7, 1])("flies a loop from 450 knots with stick %s", (pull) => {
        const rig = air(450, 3000);
        rig.pilot.throttle = 1;
        const up = new Vector3();
        let turned = 0;
        let lowestUp = 1;
        let sideslip = 0;
        rig.run(60, () => {
            if (turned > 355) return;
            turned += ((rig.state.angularVelocity.x * 180) / Math.PI) * rig.delta;
            lowestUp = Math.min(lowestUp, up.set(0, 1, 0).applyQuaternion(rig.state.orientation).y);
            sideslip = Math.max(sideslip, Math.abs(rig.state.sideslip));
            rig.pilot.elevator = turned > 355 ? 0 : pull;
        });
        expect(turned).toBeGreaterThan(355);
        expect(lowestUp).toBeLessThan(-0.9);
        expect(sideslip).toBeLessThan(5);
        expect(rig.state.stalled).toBe(false);
    });

    it("sustains seven to nine g near 450 knots", () => {
        const rig = air(450, 300);
        rig.pilot.throttle = 1;
        rig.run(20, () => {
            const { state, pilot } = rig;
            pilot.aileron = Math.max(-1, Math.min(1, (82.6 - state.bank) / 40));
            const pull = 0.9 + (state.indicatedAirspeed - 450) / 60 - state.velocity.y / 100;
            pilot.elevator = state.bank > 65 ? Math.max(0, Math.min(1, pull)) : 0;
        });
        expect(rig.state.loadFactor).toBeGreaterThan(7);
        expect(rig.state.loadFactor).toBeLessThan(9.3);
        expect(rig.state.indicatedAirspeed).toBeGreaterThan(420);
    });
});

describe("F-16 autopilot", () => {
    it("lands by itself and stops within the usual distance", () => {
        const rig = new Rig("f16");
        const result = rig.autoland();
        const [touchdown] = rig.touchdowns;
        expect(rig.state.crashed).toBeNull();
        expect(result.worstAt200).toBeLessThan(30);
        expect(touchdown.sinkRateFeetPerMinute).toBeLessThan(400);
        expect(Math.abs(touchdown.cross)).toBeLessThan(5);
        const roll = rig.state.position.x - touchdown.along;
        expect(roll).toBeGreaterThan(600);
        expect(roll).toBeLessThan(1150);
    });

    it("goes around", () => {
        const rig = new Rig("f16").air({ speed: 160, altitude: 100, gear: true, along: -2000 });
        rig.engage();
        rig.autoflight.command({ kind: "goAround", altitude: 1500 }, rig.state);
        let lowest = Infinity;
        rig.run(90, () => {
            lowest = Math.min(lowest, rig.state.position.y);
            if (rig.state.verticalSpeed > 300) rig.pilot.gearDown = false;
        });
        expect(rig.state.crashed).toBeNull();
        expect(lowest).toBeGreaterThan(90);
        expect(Math.abs(rig.state.position.y - 1500 * 0.3048)).toBeLessThan(60);
    });
});
