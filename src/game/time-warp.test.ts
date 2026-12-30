import { describe, expect, it } from "vitest";
import { airport, RouteRig } from "../route/flight-rig";
import { PACES, TimeWarp, warpRefusal } from "./time-warp";

describe("accelerated time", () => {
    it("is refused on the ground, by hand and near the ground", () => {
        const rig = new RouteRig("a320");
        const warp = new TimeWarp();
        expect(warp.next(rig.session)).toContain("起飞后按 Z");
        expect(warp.pace).toBe(1);
        rig.takeOff();
        expect(warpRefusal(rig.session)).toContain("1500 英尺");
    });

    it("is refused without an autopilot", () => {
        expect(warpRefusal(new RouteRig("c172").session)).toContain("没有自动驾驶");
    });

    it("steps through the paces and returns to normal before the approach", () => {
        const rig = new RouteRig("a320");
        const { session, route } = rig;
        route.setAirport(airport("west"), session.state);
        rig.takeOff();
        const keys = { held: new Set<string>(), axis: () => 0 };
        const fly = (until: () => boolean, warp?: TimeWarp) => {
            let reason = "";
            for (let i = 0; i < 60 * 1500 && !until() && !reason; i++) {
                session.tick(1 / 60, keys, null);
                reason = warp?.check(session) ?? "";
            }
            return reason;
        };
        fly(() => warpRefusal(session) === "");
        const warp = new TimeWarp();
        for (const pace of [...PACES.slice(1), 1, 2]) {
            warp.next(session);
            expect(warp.pace).toBe(pace);
        }
        const reason = fly(() => session.state.onGround, warp);
        expect(reason).toContain("快到机场");
        expect(warp.pace).toBe(1);
        expect(route.tracker!.toEntry).toBeGreaterThan(1500);
        expect(session.autoflight.state.approachArmed).toBe(false);
    });

    it("slows down when the computer cannot keep up", () => {
        const rig = new RouteRig("a320").takeOff();
        const warp = new TimeWarp();
        const { state } = rig;
        state.heightAboveGround = 1000;
        while (warp.pace < 8) warp.next(rig.session);
        for (let i = 0; i < 200; i++) warp.measure(16, 8);
        expect(warp.pace).toBe(4);
        expect(warp.label).toContain("4 倍速");
    });
});
