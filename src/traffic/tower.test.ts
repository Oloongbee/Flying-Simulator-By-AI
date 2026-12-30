import { describe, expect, it } from "vitest";
import type { AircraftId, World } from "../core/types";
import type { Message } from "../game/messages";
import { airport, RouteRig } from "../route/flight-rig";
import { createTerrainData } from "../world/terrain-data";
import type { ScenarioId } from "../game/scenarios";
import { Traffic } from "./traffic";

const STEP = 1 / 60;
const { heightAt } = createTerrainData();
const sampler = { heightAt } as World["sampler"];
const NO_KEYS = { held: new Set<string>(), axis: () => 0 };

/** A flight with other aircraft around it, and what the tower said. */
class Radio {
    readonly rig: RouteRig;
    readonly traffic: Traffic;
    readonly heard: Message[] = [];

    constructor(id: AircraftId, scenario: ScenarioId) {
        this.rig = new RouteRig(id, scenario);
        this.traffic = new Traffic(this.rig.session, sampler, (message) =>
            this.heard.push(message)
        );
    }

    /** Messages to the player, in order. */
    get told(): string[] {
        return this.heard
            .filter(({ kind, text }) => kind === "tower" && text.startsWith("青屿 1208"))
            .map(({ text }) => text);
    }

    run(seconds: number, done = () => false): this {
        const { session } = this.rig;
        for (let time = 0; time < seconds && !done(); time += STEP) {
            session.tick(STEP, NO_KEYS, null);
            this.traffic.tick(STEP);
        }
        return this;
    }
}

const has = (list: string[], ...parts: string[]) => {
    let from = 0;
    for (const part of parts) {
        const index = list.findIndex((text, i) => i >= from && text.includes(part));
        expect(index, `${part} in\n${list.join("\n")}`).toBeGreaterThanOrEqual(0);
        from = index + 1;
    }
};

describe("the tower", () => {
    it("clears a take-off, follows the climb and clears the landing far away", () => {
        const radio = new Radio("a320", "takeoff");
        const { rig, traffic } = radio;
        const { state, session, route } = rig;
        route.setAirport(airport("west"), state);
        radio.run(6);
        has(radio.told, "可以起飞");
        rig.takeOff();
        radio.run(20);
        has(radio.told, "可以起飞", "已看到你离地");
        expect(session.autoflight.state.autopilot).toBe(true);
        radio.run(2400, () => state.onGround && state.groundSpeed < 5);
        expect(state.crashed).toBeNull();
        expect(traffic.field!.plan.airport.id).toBe("west");
        has(radio.told, "已看到你离地", "继续进近", "可以落地", "离开跑道");
        expect(radio.told.some((text) => text.includes("复飞"))).toBe(false);
    });

    it("clears an automatic landing that begins close to the airport", () => {
        const radio = new Radio("a320", "approach");
        radio.run(130);
        has(radio.told, "可以落地");
        expect(radio.traffic.field!.reserved).toBe(true);
    });

    it("tells a parked aircraft to taxi once an engine runs", () => {
        const radio = new Radio("a320", "coldStart");
        radio.run(5);
        expect(radio.told).toHaveLength(0);
        radio.rig.state.engine.running = true;
        radio.traffic.tick(STEP);
        has(radio.told, "停在跑道外等待");
    });

    it("sends the player around when somebody is still on the runway", () => {
        const radio = new Radio("a320", "approach");
        const { field } = radio.traffic;
        const waiting = field!.movers.find((mover) => mover.holding)!;
        waiting.cleared = true;
        for (let time = 0; time < 14; time += STEP) waiting.update(STEP);
        // It stops on the runway.
        waiting.update = () => {};
        const { state } = radio.rig;
        radio.run(400, () => state.heightAboveGround < 40 || state.onGround);
        has(radio.told, "复飞，跑道上有飞机");
        expect(radio.told.some((text) => text.includes("可以落地"))).toBe(false);
    });

    it("has the name of the airport", () => {
        const radio = new Radio("c172", "takeoff");
        radio.run(5);
        expect(radio.heard.some(({ speaker }) => speaker === "青屿塔台")).toBe(true);
    });
});
