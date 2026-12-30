import { describe, expect, it } from "vitest";
import { airport, expectParked, expectTrip, RouteRig, tripsOf } from "./flight-rig";

describe("automatic flights", () => {
    it.each(tripsOf("kingair350", "f16"))("%s flies to %s (%s), lands and stops", (id, to) => {
        expectTrip(id, to);
    });

    it.each([
        ["kingair350", "valley"],
        ["kingair350", "north"],
        ["a320", "west"],
        ["a320", "north"],
        ["b747", "east"],
        ["a380", "west"],
    ] as const)("%s reaches %s in a gusty wind", (id, to) => {
        const wind = { windDirection: 200, windSpeed: 12, gustSpeed: 16, turbulence: 0.3 };
        const rig = new RouteRig(id, "takeoff", { weather: wind });
        rig.route.setAirport(airport(to), rig.state);
        rig.takeOff();
        expect(rig.arrive()).toBe(true);
        expectParked(rig, to);
        // Into the wind, except where only one direction is open.
        if (to !== "valley") {
            const { heading } = rig.session.setup.target.end;
            expect(Math.cos(((heading - 200) * Math.PI) / 180)).toBeGreaterThan(0);
        }
    });

    it("lands, takes off again from there and flies to the next airport", () => {
        const rig = new RouteRig("a320");
        rig.route.setAirport(airport("harbor"), rig.state);
        rig.takeOff();
        expect(rig.arrive()).toBe(true);
        expectParked(rig, "harbor");
        expect(rig.session.setup.departure.airport.id).toBe("harbor");
        rig.route.setAirport(airport("east"), rig.state);
        rig.takeOff();
        expect(rig.route.following).toBe(true);
        expect(rig.arrive()).toBe(true);
        expectParked(rig, "east");
    });
});
