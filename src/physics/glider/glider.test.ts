import { Vector3 } from "three";
import { describe, expect, it } from "vitest";
import type { ControlInputs, WeatherSettings } from "../../core/types";
import { createDefaultControls, FlightModel } from "../flight-model";
import { flatTerrain } from "../test-pilot";
import { createWindField } from "../wind";

const log = (...values: unknown[]) => process.env.FLIGHT_REPORT && console.log(...values);

const calm: WeatherSettings = { windDirection: 90, windSpeed: 0, gustSpeed: 0, turbulence: 0 };
const KNOT = 0.514444;

function make(weather = calm) {
    const model = new FlightModel(flatTerrain(0), createWindField(weather), { aircraft: "ask21" });
    const controls = createDefaultControls();
    controls.parkingBrake = false;
    return { model, controls, state: model.state };
}

type Rig = ReturnType<typeof make>;

function run(rig: Rig, seconds: number, pilot?: (controls: ControlInputs) => void) {
    for (let time = 0; time < seconds; time += 1 / 60) {
        pilot?.(rig.controls);
        rig.model.step(rig.controls, 1 / 60);
    }
}

const limit = (value: number) => Math.max(-1, Math.min(1, value));

/** Holds a speed with the elevator and a bank with the ailerons, ball centred. */
function hold(rig: Rig, knots: number, bank = 0) {
    let pitch = rig.state.pitch;
    return (controls: ControlInputs) => {
        const { state } = rig;
        pitch += (state.indicatedAirspeed - knots) * 0.004;
        controls.elevator = limit((pitch - state.pitch) * 0.1 - state.angularVelocity.x * 1.5);
        controls.aileron = limit((bank - state.bank) * 0.05 + state.angularVelocity.z * 1.2);
        controls.rudder = limit(state.sideslip * 0.08 + controls.aileron * 0.3);
    };
}

function air(knots: number, height = 2000, weather = calm) {
    const rig = make(weather);
    rig.model.resetInAir({
        position: new Vector3(0, height, 0),
        heading: 90,
        airspeedKnots: knots,
        flaps: 0,
        throttle: 0,
        engineRunning: true,
    });
    rig.controls.elevatorTrim = rig.model.trimSetting;
    return rig;
}

function polar(knots: number, brake = 0) {
    const rig = air(knots);
    rig.controls.speedBrake = brake;
    const pilot = hold(rig, knots);
    run(rig, 40, pilot);
    const start = rig.state.position.clone();
    run(rig, 20, pilot);
    const sink = (start.y - rig.state.position.y) / 20;
    const distance = Math.hypot(rig.state.position.x - start.x, rig.state.position.z - start.z);
    return { sink, ratio: distance / (start.y - rig.state.position.y) };
}

function launch(weather = calm, pitch = 40) {
    const rig = make(weather);
    rig.model.resetOnGround({ position: new Vector3(), heading: 90, engineRunning: true });
    const winch = rig.model.winch!;
    winch.place(new Vector3(1650, 0, 0));
    winch.start();
    let target = 0;
    let lift = 0;
    let steepest = 0;
    let fastest = 0;
    let pull = 0;
    let last = 0;
    run(rig, 90, (controls) => {
        const { state } = rig;
        if (winch.status !== "pulling") return;
        if (!state.onGround && !lift) lift = winch.elapsed;
        if (winch.elapsed < 1) pull = Math.max(pull, state.groundSpeed * KNOT - last);
        if (winch.elapsed < 0.5) last = state.groundSpeed * KNOT;
        steepest = Math.max(steepest, state.pitch);
        fastest = Math.max(fastest, state.indicatedAirspeed);
        const height = state.position.y;
        target = Math.min(pitch, state.indicatedAirspeed > 38 ? 8 + height * 0.35 : 3);
        controls.elevator = limit((target - state.pitch) * 0.08 - state.angularVelocity.x * 1.5);
        controls.aileron = limit(-state.bank * 0.05 + state.angularVelocity.z);
    });
    const feet = (winch.endHeight ?? 0) / 0.3048;
    return { rig, winch, lift, steepest, fastest, feet };
}

describe("ASK 21 polar", () => {
    it("sinks as the handbook says", () => {
        const values = [40, 49, 80].map((knots) => polar(knots));
        log("polar", JSON.stringify(values), JSON.stringify(polar(54, 1)));
        expect(values[0].sink).toBeGreaterThan(0.62);
        expect(values[0].sink).toBeLessThan(0.78);
        expect(values[1].ratio).toBeGreaterThan(32);
        expect(values[1].ratio).toBeLessThan(36);
        expect(values[2].sink).toBeGreaterThan(1.75);
        expect(values[2].sink).toBeLessThan(2.25);
    });

    it("glides about 1 in 6.5 with the air brakes out", () => {
        const { ratio } = polar(54, 1);
        expect(ratio).toBeGreaterThan(5.8);
        expect(ratio).toBeLessThan(7.3);
    });
});

describe("ASK 21 handling", () => {
    it("stalls near 35 knots and drops the nose", () => {
        const rig = air(48);
        let slowest = 99;
        let stalledAt = 0;
        let pitch = rig.state.pitch;
        run(rig, 40, (controls) => {
            pitch += 0.4 / 60;
            const { state } = rig;
            controls.elevator = stalledAt
                ? 1
                : limit((pitch - state.pitch) * 0.2 - state.angularVelocity.x * 2);
            controls.aileron = limit(-state.bank * 0.05 + state.angularVelocity.z);
            slowest = Math.min(slowest, state.indicatedAirspeed);
            if (state.stalled && !stalledAt) stalledAt = state.indicatedAirspeed;
        });
        log("stall", stalledAt, slowest);
        expect(slowest).toBeGreaterThan(30);
        expect(slowest).toBeLessThan(38);
    });

    it("rolls from 45 to -45 degrees in 4 to 5 seconds at 55 knots", () => {
        const rig = air(55);
        run(rig, 8, hold(rig, 55, 45));
        let time = 0;
        while (rig.state.bank > -45 && time < 12) {
            run(rig, 0.1, (controls) => {
                controls.aileron = -1;
                controls.rudder = limit(-0.6 + rig.state.sideslip * 0.08);
            });
            time += 0.1;
        }
        log("roll", time);
        expect(time).toBeGreaterThan(3.6);
        expect(time).toBeLessThan(5.4);
    });

    it("yaws against the aileron without rudder", () => {
        const rig = air(50);
        const heading = rig.state.heading;
        run(rig, 1, (controls) => (controls.aileron = 1));
        log("adverse", rig.state.heading - heading, rig.state.sideslip);
        expect(rig.state.heading).toBeLessThan(heading - 0.5);
    });
});

describe("ASK 21 on the ground", () => {
    it("rests on the nose wheel and lets a wing down without breaking", () => {
        const rig = make();
        rig.model.resetOnGround({ position: new Vector3(), heading: 90, engineRunning: true });
        run(rig, 15);
        expect(rig.state.crashed).toBeNull();
        expect(rig.state.wheels[0].onGround).toBe(true);
        expect(Math.abs(rig.state.bank)).toBeGreaterThan(4);
        expect(Math.abs(rig.state.bank)).toBeLessThan(10);
        expect(Math.abs(rig.state.pitch)).toBeLessThan(2);
        expect(rig.state.engines[0].thrust).toBe(0);
    });

    it("breaks a wing tip that touches at speed", () => {
        const rig = air(50, 1.0);
        run(rig, 3, (controls) => (controls.aileron = 1));
        expect(rig.state.crashed).toBe("wingStrike");
    });
});

describe("winch launch", () => {
    it("reaches 1000 to 1400 feet, higher into wind", () => {
        const still = launch();
        const windy = launch({ ...calm, windSpeed: 15, gustSpeed: 15 });
        for (const each of [still, windy]) {
            log("winch", each.feet, each.lift, each.steepest, each.fastest, each.winch.status);
        }
        expect(still.rig.state.crashed).toBeNull();
        expect(still.winch.status).toBe("released");
        expect(still.lift).toBeGreaterThan(1.5);
        expect(still.lift).toBeLessThan(4.5);
        expect(still.feet).toBeGreaterThan(1000);
        expect(still.feet).toBeLessThan(1450);
        expect(still.fastest).toBeLessThan(75);
        expect(windy.feet).toBeGreaterThan(still.feet + 30);
    });

    it("parts the weak link when the pilot yanks", () => {
        const rig = make();
        rig.model.resetOnGround({ position: new Vector3(), heading: 90, engineRunning: true });
        rig.model.winch!.place(new Vector3(1650, 0, 0));
        rig.model.winch!.start();
        run(rig, 20, (controls) => {
            const { state } = rig;
            const gentle = limit((15 - state.pitch) * 0.08 - state.angularVelocity.x);
            controls.elevator = state.position.y > 40 && state.indicatedAirspeed > 52 ? 1 : gentle;
        });
        expect(rig.model.winch!.status).toBe("broken");
    });
});
