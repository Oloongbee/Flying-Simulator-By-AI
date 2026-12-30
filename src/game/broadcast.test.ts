import { describe, expect, it } from "vitest";
import { airport, RouteRig } from "../route/flight-rig";
import { CabinAnnouncer } from "./cabin-announcer";
import { duration, MessageQueue, radioDigits, type Message } from "./messages";

const message = (text: string, kind: Message["kind"] = "tower"): Message => ({
    kind,
    speaker: "塔台",
    text,
});

describe("messages", () => {
    it("come one after the other, the tower before the cabin", () => {
        const queue = new MessageQueue();
        const begun: string[] = [];
        queue.onBegin = ({ text }) => begun.push(text);
        queue.add(message("first", "cabin"));
        queue.update(0.1);
        queue.add(message("second", "cabin"));
        queue.add(message("tower"));
        for (let time = 0; time < 14; time += 0.1) queue.update(0.1);
        expect(begun).toEqual(["first", "tower", "second"]);
        for (let time = 0; time < 10; time += 0.1) queue.update(0.1);
        expect(queue.current).toBeNull();
    });

    it("are dropped when they had to wait too long", () => {
        const queue = new MessageQueue();
        const begun: string[] = [];
        queue.onBegin = ({ text }) => begun.push(text);
        queue.add(message("x".repeat(100)));
        queue.update(0.1);
        queue.add(message("late"));
        for (let time = 0; time < duration(message("x".repeat(100))) + 5; time += 0.1) {
            queue.update(0.1);
        }
        expect(begun).toHaveLength(1);
    });

    it("spell digits as on the radio", () => {
        expect(radioDigits("跑道 27，风 100 度")).toBe("跑道 两拐，风 幺洞洞 度");
    });
});

describe("cabin announcements", () => {
    it("accompany a whole flight, each once and in order", () => {
        const rig = new RouteRig("a320");
        const { session, route, state } = rig;
        route.setAirport(airport("west"), state);
        const announcer = new CabinAnnouncer();
        announcer.reset(session);
        const said: string[] = [];
        const listen = (delta: number) => {
            const text = announcer.update(session, delta);
            if (text) said.push(text);
        };
        for (let i = 0; i < 300; i++) listen(1 / 60);
        rig.takeOff();
        const keys = { held: new Set<string>(), axis: () => 0 };
        for (let i = 0; i < 60 * 1800 && !(state.onGround && state.groundSpeed < 5); i++) {
            session.tick(1 / 60, keys, null);
            listen(1 / 60);
        }
        const order = ["马上起飞", "已经平飞", "开始下降", "马上着陆", "已经降落在西屿"];
        expect(said).toHaveLength(order.length);
        order.forEach((part, i) => expect(said[i]).toContain(part));
    });

    it("do not take a hill below for the runway", () => {
        const { session, state } = new RouteRig("a320", "freeFlight");
        const announcer = new CabinAnnouncer();
        announcer.reset(session);
        state.verticalSpeed = -900;
        state.heightAboveGround = 300;
        for (let i = 0; i < 600; i++) {
            expect(announcer.update(session, 1 / 60)).not.toContain("着陆");
        }
    });

    it("are only made in aircraft with a cabin", () => {
        const { session } = new RouteRig("f16");
        const announcer = new CabinAnnouncer();
        announcer.reset(session);
        for (let i = 0; i < 600; i++) expect(announcer.update(session, 1 / 60)).toBe("");
    });
});
