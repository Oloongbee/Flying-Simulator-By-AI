import { Vector3 } from "three";
import { afterAll, describe, expect, it } from "vitest";
import { HOME_AIRPORT } from "../world/layout";
import { FOOT } from "./c172-data";
import { flatTerrain, FRAME, Pilot, wrapDegrees } from "./test-pilot";

const results: { item: string; target: string; measured: string }[] = [];

function check(
    item: string,
    measured: number,
    minimum: number,
    maximum: number,
    unit: string
): void {
    results.push({ item, target: `${minimum}..${maximum} ${unit}`, measured: measured.toFixed(2) });
    expect(measured, item).toBeGreaterThanOrEqual(minimum);
    expect(measured, item).toBeLessThanOrEqual(maximum);
}

afterAll(() => console.table(results));

function stallSpeed(flaps: 0 | 30): number {
    const pilot = new Pilot().air(flaps ? 65 : 75, { altitude: 1000 * 0.3, flaps, throttle: 0 });
    let minimum = Infinity;
    pilot.run(45, () => {
        pilot.holdAltitude(300);
        pilot.holdBank(0);
        if (pilot.state.loadFactor > 0.9) {
            minimum = Math.min(minimum, pilot.state.calibratedAirspeed);
        }
    });
    return minimum;
}

function takeoff() {
    const pilot = new Pilot().ground();
    pilot.controls.flapLever = 10;
    pilot.controls.parkingBrake = true;
    // Let the flaps run out and the engine reach full power against the brakes.
    pilot.controls.throttle = 1;
    pilot.run(5);
    pilot.controls.parkingBrake = false;
    const start = pilot.state.position.x;
    let roll = 0;
    let over = 0;
    let airborne = false;
    pilot.run(45, () => {
        const state = pilot.state;
        // Ground roll ends at the last moment a wheel touches.
        if (!over && state.onGround) roll = state.position.x - start;
        if (!over && state.heightAboveGround > 50 * FOOT) over = state.position.x - start;
        const course = 90 - Math.max(-5, Math.min(5, state.position.z));
        if (state.onGround) {
            const error = wrapDegrees(course - state.heading);
            pilot.controls.rudder = Math.max(-1, Math.min(1, error * 0.2 + state.turnRate * -0.05));
            if (state.indicatedAirspeed > 51) pilot.holdPitch(9);
        } else {
            if (!airborne) pilot.presetPitch(8);
            airborne = true;
            pilot.holdSpeedWithPitch(58);
            pilot.holdHeading(90, 10);
        }
    });
    return { roll: roll / FOOT, over: over / FOOT, crashed: pilot.state.crashed };
}

function landing() {
    const pilot = new Pilot().air(61, { altitude: 25, flaps: 30, throttle: 0.3 });
    let touchdown = 0;
    let time = 0;
    let sink = 0;
    let stop = 0;
    pilot.model.onTouchdown = (event) => {
        if (!touchdown) {
            touchdown = event.position.x;
            sink = event.sinkRateFeetPerMinute;
            time = event.time;
        }
    };
    pilot.run(60, () => {
        const state = pilot.state;
        const height = state.heightAboveGround;
        if (!touchdown) {
            pilot.holdBank(0);
            if (height > 5) {
                pilot.holdVerticalSpeed(-1.6);
                pilot.holdSpeedWithThrottle(61);
            } else {
                pilot.controls.throttle = 0;
                pilot.holdVerticalSpeed(-Math.max(0.35, height * 0.35), 9);
            }
        } else {
            pilot.controls.throttle = 0;
            pilot.controls.aileron = 0;
            pilot.controls.rudder = Math.max(
                -1,
                Math.min(1, wrapDegrees(90 - state.heading) * 0.2)
            );
            const rolling = state.time - time;
            pilot.controls.elevator = rolling < 1 ? pilot.controls.elevator : 0.3;
            pilot.controls.brakeLeft = pilot.controls.brakeRight = rolling > 1.5 ? 0.7 : 0;
            if (!stop && state.groundSpeed < 0.5) stop = state.position.x;
        }
    });
    return { distance: (stop - touchdown) / FOOT, sink, crashed: pilot.state.crashed };
}

describe("handbook performance at sea level, 1157 kg", () => {
    it("stalls at 53 knots clean", () => {
        check("stall flaps 0", stallSpeed(0), 50, 56, "KCAS");
    });

    it("stalls at 48 knots with full flaps", () => {
        check("stall flaps 30", stallSpeed(30), 45, 51, "KCAS");
    });

    it("reaches 126 knots in level flight", () => {
        const pilot = new Pilot().air(120, { throttle: 1 });
        pilot.run(90, () => {
            pilot.holdAltitude(300);
            pilot.holdBank(0);
        });
        check("max level speed", pilot.state.trueAirspeed, 121, 131, "kt");
    });

    it("climbs at 730 feet per minute at 74 knots", () => {
        const pilot = new Pilot().air(74, { throttle: 1, altitude: 50 });
        const fly = () => {
            pilot.holdSpeedWithPitch(74);
            pilot.holdBank(0);
        };
        pilot.run(20, fly);
        const height = pilot.state.altitude;
        pilot.run(20, fly);
        check(
            "climb rate 74 KIAS",
            ((pilot.state.altitude - height) / 20 / FOOT) * 60,
            630,
            830,
            "ft/min"
        );
    });

    it("takes off within the handbook distances with flaps 10", () => {
        const run = takeoff();
        expect(run.crashed).toBeNull();
        check("takeoff ground roll", run.roll, 768, 1152, "ft");
        check("takeoff over 50 ft", run.over, 1304, 1956, "ft");
    });

    it("stops within the handbook landing roll", () => {
        const run = landing();
        expect(run.crashed).toBeNull();
        check("landing ground roll", run.distance, 431, 719, "ft");
        check("landing test sink rate", run.sink, 0, 350, "ft/min");
    });

    it("glides about 9 to 1 with a windmilling propeller", () => {
        const pilot = new Pilot().air(68, { engine: false, altitude: 600, throttle: 0 });
        const fly = () => {
            pilot.holdSpeedWithPitch(68);
            pilot.holdBank(0);
        };
        pilot.run(20, fly);
        const from = pilot.state.position.clone();
        pilot.run(30, fly);
        const to = pilot.state.position;
        const ratio = Math.hypot(to.x - from.x, to.z - from.z) / (from.y - to.y);
        check("glide ratio 68 KIAS", ratio, 8, 10, ":1");
    });

    it("turns 2300 to 2400 rpm static and idles at 600 to 700", () => {
        const pilot = new Pilot().ground();
        pilot.controls.parkingBrake = true;
        pilot.run(8);
        check("idle rpm", pilot.state.engine.revolutionsPerMinute, 600, 700, "rpm");
        pilot.controls.throttle = 1;
        pilot.run(8);
        check("static rpm", pilot.state.engine.revolutionsPerMinute, 2300, 2400, "rpm");
    });

    it("holds still at full throttle with the parking brake", () => {
        const pilot = new Pilot().ground();
        pilot.controls.parkingBrake = true;
        pilot.run(2);
        const from = pilot.state.position.clone();
        pilot.controls.throttle = 1;
        pilot.run(20);
        const moved = Math.hypot(pilot.state.position.x - from.x, pilot.state.position.z - from.z);
        check("creep, brake + full power", moved, 0, 0.3, "m");
        check("residual speed", pilot.state.velocity.length(), 0, 0.01, "m/s");
    });

    it("stays put or creeps slowly at idle without brakes", () => {
        const pilot = new Pilot().ground();
        const from = pilot.state.position.clone();
        pilot.run(30);
        check("creep at idle in 30 s", pilot.state.position.distanceTo(from), 0, 15, "m");
    });

    it("has a lightly damped phugoid of 20 to 40 seconds", () => {
        const pilot = new Pilot().air(100, { altitude: 600, throttle: 0.7 });
        const peaks: { time: number; speed: number }[] = [];
        const troughs: number[] = [];
        let previous = 0;
        let earlier = 0;
        pilot.run(100, (time) => {
            pilot.controls.elevator = time < 2 ? 0.12 : 0;
            pilot.controls.aileron = -pilot.state.bank * 0.03;
            const speed = pilot.state.trueAirspeed;
            if (time > 5 && previous > earlier && previous > speed)
                peaks.push({ time, speed: previous });
            if (time > 5 && previous < earlier && previous < speed) troughs.push(previous);
            earlier = previous;
            previous = speed;
        });
        expect(peaks.length).toBeGreaterThanOrEqual(2);
        check("phugoid period", peaks[1].time - peaks[0].time, 20, 40, "s");
        const decay = (peaks[1].speed - troughs[1]) / (peaks[0].speed - troughs[0]);
        check("phugoid amplitude ratio", decay, 0.2, 0.97, "per cycle");
    });

    it("flies hands off for a minute when trimmed", () => {
        const pilot = new Pilot().air(100, { altitude: 600, throttle: 0.7 });
        let bank = 0;
        let speed = 0;
        let height = 0;
        pilot.run(60, () => {
            bank = Math.max(bank, Math.abs(pilot.state.bank));
            speed = Math.max(speed, Math.abs(pilot.state.indicatedAirspeed - 100));
            height = Math.max(height, Math.abs(pilot.state.altitude - 600));
        });
        check("hands off trim (100 kt)", pilot.controls.elevatorTrim, -0.4, 0.4, "");
        check("hands off max bank", bank, 0, 10, "deg");
        check("hands off speed drift", speed, 0, 8, "kt");
        check("hands off height drift", height, 0, 150, "m");
    });

    it("can be trimmed from 55 to 120 knots", () => {
        for (const knots of [55, 120]) {
            const pilot = new Pilot().air(knots, { throttle: knots > 100 ? 0.95 : 0.4 });
            check(`trim needed at ${knots} kt`, pilot.model.trimSetting, -0.95, 0.95, "");
        }
    });

    it("enters a spin and recovers with standard inputs", () => {
        const pilot = new Pilot().air(65, { altitude: 2000, throttle: 0 });
        // Raise the nose steadily until the wing lets go.
        pilot.run(30, (time) => {
            if (pilot.state.stalled) return;
            pilot.holdPitch(8 + time * 1.2);
            pilot.holdBank(0);
        });
        expect(pilot.state.stalled).toBe(true);
        pilot.controls.elevator = 1;
        pilot.controls.rudder = -1;
        pilot.controls.aileron = 0;
        pilot.run(5);
        check("spin yaw rate", -pilot.state.turnRate, 90, 250, "deg/s");
        check("spin angle of attack", pilot.state.angleOfAttack, 20, 60, "deg");
        expect(pilot.state.stalled).toBe(true);

        pilot.controls.rudder = 1;
        pilot.controls.elevator = -0.3;
        let recovery = 0;
        pilot.run(20, (time) => {
            const state = pilot.state;
            if (!recovery && !state.stalled && Math.abs(state.turnRate) < 60) {
                recovery = time + FRAME;
                pilot.controls.elevator = 0;
            }
            if (!recovery) return;
            // Rudder neutral, wings level, then ease out of the dive at about 2 g.
            pilot.holdBank(0);
            const target = state.pitch < -3 ? 2 : 1;
            const stick = pilot.controls.elevator + (target - state.loadFactor) * 0.01;
            pilot.controls.elevator = Math.max(-0.1, Math.min(0.3, stick));
        });
        check("spin recovery time", recovery, 0.01, 4, "s");
        check("rotation after recovery", Math.abs(pilot.state.turnRate), 0, 10, "deg/s");
        expect(pilot.state.stalled).toBe(false);
        expect(pilot.state.crashed).toBeNull();
    });
});

describe("scripted circuit", () => {
    it("takes off, flies a left pattern, lands and stops", () => {
        const runway = HOME_AIRPORT.ends[0];
        const pilot = new Pilot(flatTerrain(HOME_AIRPORT.elevation));
        pilot.ground(new Vector3(runway.threshold.x + 30, 0, runway.threshold.z), runway.heading);
        const aim = runway.threshold.x + 200;
        const elevation = HOME_AIRPORT.elevation;
        type Leg =
            "roll" | "climb" | "crosswind" | "downwind" | "base" | "final" | "flare" | "stop";
        let leg: Leg = "roll";
        let sink = 0;
        let touchdownX = 0;
        let touchdownZ = 0;
        let touched = 0;
        let ceiling = 0;
        pilot.model.onTouchdown = (event) => {
            // A skip just after lift-off is not the landing.
            if (touched || event.time < 120) return;
            touched = event.time;
            sink = event.sinkRateFeetPerMinute;
            touchdownX = event.position.x;
            touchdownZ = event.position.z;
        };
        const controls = pilot.controls;
        let initialClimb = false;
        const steer = () => {
            const state = pilot.state;
            const course = 90 - Math.max(-8, Math.min(8, state.position.z * 0.8));
            const error = wrapDegrees(course - state.heading);
            controls.rudder = Math.max(-1, Math.min(1, error * 0.2 - state.turnRate * 0.05));
        };
        pilot.run(600, () => {
            const state = pilot.state;
            const { x, z } = state.position;
            const height = state.altitude - elevation;
            ceiling = Math.max(ceiling, height);
            if (touched && (leg === "final" || leg === "flare")) leg = "stop";
            if (leg === "roll") {
                controls.throttle = 1;
                controls.flapLever = 10;
                steer();
                if (state.indicatedAirspeed > 51) pilot.holdPitch(9);
                if (state.heightAboveGround > 3) leg = "climb";
            } else if (leg === "climb") {
                if (!initialClimb) pilot.presetPitch(8);
                initialClimb = true;
                pilot.holdSpeedWithPitch(height < 40 ? 65 : 76);
                pilot.holdHeading(90, 15);
                if (height > 100) controls.flapLever = 0;
                if (x > 1500 && height > 150) leg = "crosswind";
            } else if (leg === "crosswind" || leg === "downwind" || leg === "base") {
                const target = leg === "base" ? 170 : 250;
                pilot.holdAltitude(elevation + target);
                pilot.holdSpeedWithThrottle(leg === "base" ? 70 : 85);
                if (leg === "crosswind") {
                    pilot.holdHeading(0);
                    if (z < -900) leg = "downwind";
                } else if (leg === "downwind") {
                    pilot.holdHeading(270 + Math.max(-25, Math.min(25, (z + 1200) * 0.1)));
                    if (x < -3700) leg = "base";
                } else {
                    controls.flapLever = 10;
                    pilot.holdHeading(180);
                    if (z > -450) leg = "final";
                }
            } else if (leg === "final") {
                controls.flapLever = state.heightAboveGround > 100 ? 20 : 30;
                pilot.holdHeading(90 - Math.max(-30, Math.min(30, z * 0.2)), 20);
                const path = Math.max(0, (aim - x) * Math.tan((3 * Math.PI) / 180));
                const nominal = -state.groundSpeed * 0.514444 * Math.tan((3 * Math.PI) / 180);
                const correction = Math.max(-2.5, Math.min(2.5, (path - height) * 0.15));
                pilot.holdVerticalSpeed(nominal + correction);
                pilot.holdSpeedWithThrottle(65);
                if (state.heightAboveGround < 5) leg = "flare";
            } else if (leg === "flare") {
                controls.throttle = 0;
                pilot.holdBank(0);
                pilot.holdVerticalSpeed(-Math.max(0.35, state.heightAboveGround * 0.35), 9);
            } else {
                controls.throttle = 0;
                controls.aileron = 0;
                steer();
                const rolling = state.time - touched;
                if (rolling > 1) controls.elevator = 0.3;
                controls.brakeLeft = controls.brakeRight = rolling > 1.5 ? 0.6 : 0;
            }
        });
        const state = pilot.state;
        console.table({
            sink,
            touchdownX,
            touchdownZ,
            stopX: state.position.x,
            ceiling,
            time: touched,
        });
        expect(state.crashed).toBeNull();
        expect(leg).toBe("stop");
        check("circuit touchdown sink", sink, 0, 350, "ft/min");
        check("circuit touchdown offset", Math.abs(touchdownZ), 0, 10, "m");
        check("circuit touchdown point", touchdownX - runway.threshold.x, 0, 700, "m");
        check("circuit final speed", state.groundSpeed, 0, 0.5, "kt");
        check("circuit stop point", state.position.x - runway.threshold.x, 0, 1600, "m");
    });
});
