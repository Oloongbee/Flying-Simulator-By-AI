import { describe, expect, it } from "vitest";
import { AIRCRAFT_SPECS } from "../core/aircraft-specs";
import type { KeySource } from "../input/pilot";
import { drawFailure } from "./failures";
import { scenariosFor } from "./scenarios";
import { startSession } from "./scripted-flight";
import type { Session } from "./session";

/** Holds the keys a script chooses each frame. */
function flyKeys(session: Session, seconds: number, script: (held: Set<string>) => boolean) {
    const held = new Set<string>();
    const keys: KeySource = {
        held,
        axis: (positive, negative) => Number(held.has(positive)) - Number(held.has(negative)),
    };
    for (let time = 0; time < seconds; time += 1 / 60) {
        held.clear();
        if (script(held)) return;
        session.tick(1 / 60, keys, null);
    }
}

describe("F-16 scenarios", () => {
    it("offers aerobatics to the fighter only", () => {
        const has = (id: "f16" | "a320" | "c172") =>
            scenariosFor(id).some((scenario) => scenario.id === "aerobatics");
        expect([has("f16"), has("a320"), has("c172")]).toEqual([true, false, false]);
    });

    it("fails the only engine high enough to glide back", () => {
        for (let seed = 1; seed < 40; seed++) {
            const plan = drawFailure(AIRCRAFT_SPECS.f16, seed);
            if (plan.reject) expect(plan.speed).toBeLessThan(AIRCRAFT_SPECS.f16.speeds.rotate - 5);
            else expect(plan.height).toBeGreaterThanOrEqual(2500);
        }
    });

    it("recognises loop, roll and split S flown with the keys", () => {
        const session = startSession("aerobatics", "f16");
        const tracker = session.incident.aerobatics!;
        let stage = 0;
        let turned = 0;
        let card = null;
        flyKeys(session, 200, (held) => {
            const { state } = session;
            card ??= session.incident.takeReport();
            held.add("ArrowUp");
            const rollRate = (-state.angularVelocity.z * 180) / Math.PI / 60;
            if (stage === 0) {
                if (tracker.done.length < 1) held.add("KeyS");
                else stage = 1;
            } else if (stage === 1) {
                if (state.pitch < 15) held.add("KeyS");
                else stage = 2;
            } else if (stage === 2) {
                turned += rollRate;
                if (turned < 345) held.add("KeyD");
                else if (Math.abs(rollRate) < 0.05) stage = 3;
            } else if (stage === 3) {
                // Half a roll to inverted, then pull through.
                if (Math.abs(state.bank) < 118) held.add("KeyD");
                else stage = 4;
            } else if (tracker.done.length < 3) {
                held.add("KeyS");
                held.delete("ArrowUp");
                held.add("ArrowDown");
            }
            return card !== null || state.crashed !== null;
        });
        expect(session.state.crashed).toBeNull();
        expect(tracker.done).toEqual(["loop", "roll", "splitS"]);
        expect(card!).toMatchObject({ title: "特技飞行成绩" });
    });

    it("glides back to the runway after the engine stops", () => {
        const seed = [...Array(50).keys()].find(
            (each) => !drawFailure(AIRCRAFT_SPECS.f16, each + 1).reject
        )!;
        const session = startSession("engineFailure", "f16", { seed: seed + 1 });
        flyKeys(session, 90, (held) => {
            const { state } = session;
            held.add("ArrowUp");
            if (state.indicatedAirspeed > 135 && state.pitch < 15) held.add("KeyS");
            if (state.heightAboveGround > 15 && session.controls.gearDown) {
                session.pilot.toggleGear();
            }
            return session.incident.failure !== null;
        });
        expect(session.incident.failure).not.toBeNull();
        expect(session.state.engines[0].failed).toBe(true);
        session.tick(1 / 60, { held: new Set(), axis: () => 0 }, null);
        expect(session.coaching.message).toContain("滑翔");
        // Height plus kinetic energy above 210 knots, at a glide ratio of 8.
        const { state } = session;
        const spare = (state.velocity.lengthSq() - 108 ** 2) / 19.61;
        const reach = 8 * (state.heightAboveGround + spare - 500);
        expect(reach).toBeGreaterThan(session.navigation.distance * 1852);
    });
});
