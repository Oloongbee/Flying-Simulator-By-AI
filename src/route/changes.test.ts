import { describe, expect, it } from "vitest";
import { AIRCRAFT_SPECS } from "../core/aircraft-specs";
import { pointOnRunway } from "../game/runway";
import { AIRPORTS } from "../world/layout";
import { airport, RouteRig } from "./flight-rig";
import { distanceTo } from "./geometry";
import { circlingRadius } from "./planner";
import { landingRefusal } from "./suitability";

const placeOf = ({ state }: RouteRig) => ({ east: state.position.x, south: state.position.z });

/** Puts the King Air on the valley runway, facing the mountains as after a landing. */
function inTheValley(along: number): RouteRig {
    const rig = new RouteRig("kingair350");
    const { setup, model } = rig.session;
    const field = airport("valley");
    const end = field.ends[1];
    setup.departure = setup.target = { airport: field, end };
    const position = pointOnRunway(end, along, 0, 0);
    model.resetOnGround({ position, heading: end.heading, engineRunning: true });
    return rig;
}

describe("leaving the valley", () => {
    it.each(["home", "north", "harbor", "west", "east"])("flies to %s after a landing", (to) => {
        const rig = inTheValley(700);
        rig.state.fuelLeft = 100;
        expect(rig.route.setAirport(airport(to), rig.state)).toBeNull();
        expect(rig.session.setup.departure.end.designator).toBe("16");
        expect(rig.state.heading).toBeCloseTo(160, 0);
        expect(rig.state.fuelLeft).toBe(100);
        expect(rig.notices.at(-1)).toContain("只能朝南起飞");
        rig.takeOff();
        expect(rig.arrive()).toBe(true);
        expect(rig.session.setup.target.airport.id).toBe(to);
        expect(rig.lowest).toBeGreaterThan(200);
    });

    it.each(["north", "east", "home"])("climbs over the mountains first towards %s", (to) => {
        const rig = inTheValley(40);
        rig.takeOff();
        expect(rig.route.setAirport(airport(to), rig.state)).toBeNull();
        expect(rig.route.following).toBe(true);
        expect(rig.arrive()).toBe(true);
        expect(rig.state.crashed).toBeNull();
        expect(rig.session.setup.target.airport.id).toBe(to);
        expect(rig.lowest).toBeGreaterThan(120);
    });
});

describe("changing the plan", () => {
    it("turns to another airport on the way", () => {
        const rig = new RouteRig("a320");
        rig.route.setAirport(airport("west"), rig.state);
        rig.takeOff().run(150);
        expect(rig.route.setAirport(airport("east"), rig.state)).toBeNull();
        expect(rig.route.following).toBe(true);
        expect(rig.arrive()).toBe(true);
        expect(rig.session.setup.target.airport.id).toBe("east");
        expect(rig.state.crashed).toBeNull();
    });

    it("breaks off an approach when the destination changes on final", () => {
        const rig = new RouteRig("b747");
        rig.route.setAirport(airport("harbor"), rig.state);
        rig.takeOff();
        const onFinal = () => rig.route.stage === "approach" && rig.session.navigation.distance < 5;
        expect(rig.run(1200, onFinal)).toBe(true);
        expect(rig.route.setAirport(airport("east"), rig.state)).toBeNull();
        rig.run(5);
        expect(rig.session.autoflight.state.lateralMode).toBe("heading");
        expect(rig.arrive()).toBe(true);
        expect(rig.session.setup.target.airport.id).toBe("east");
        expect(rig.touchdowns).toBe(1);
    });

    it("circles over a chosen point until the next destination", () => {
        const rig = new RouteRig("a320");
        const place = { east: -6000, south: -9000 };
        expect(rig.route.setPoint(place, rig.state)).toBeNull();
        rig.takeOff();
        expect(rig.run(900, () => rig.route.stage === "circling")).toBe(true);
        rig.run(150);
        const radius = circlingRadius(rig.session.spec);
        rig.run(400, () => {
            const range = distanceTo(placeOf(rig), place);
            expect(range).toBeGreaterThan(radius * 0.8);
            expect(range).toBeLessThan(radius * 1.25);
            return false;
        });
        expect(rig.lowest).toBeGreaterThan(250);
        rig.route.setAirport(airport("north"), rig.state);
        expect(rig.arrive()).toBe(true);
        expect(rig.session.setup.target.airport.id).toBe("north");
    });

    it("goes around and lands at the second attempt", () => {
        const rig = new RouteRig("a320");
        rig.route.setAirport(airport("east"), rig.state);
        rig.takeOff();
        const low = () => rig.route.stage === "approach" && rig.state.heightAboveGround < 100;
        expect(rig.run(1200, low)).toBe(true);
        expect(rig.session.goAround().click).toBe(true);
        expect(rig.arrive()).toBe(true);
        expect(rig.touchdowns).toBe(1);
        expect(rig.state.crashed).toBeNull();
    });

    it("descends in a circle when it starts too high next to the airport", () => {
        const rig = new RouteRig("a320", "freeFlight");
        rig.state.position.y += 1500;
        rig.route.setAirport(airport("harbor"), rig.state);
        rig.session.toggleAutopilot();
        expect(rig.arrive()).toBe(true);
        expect(rig.touchdowns).toBe(1);
        expect(rig.state.crashed).toBeNull();
    });
});

describe("the pilot stays in charge", () => {
    it("leaves the route when a target is changed by hand and returns with Z", () => {
        const rig = new RouteRig("a320");
        rig.route.setAirport(airport("west"), rig.state);
        rig.takeOff().run(60);
        rig.session.command({ kind: "changeHeading", delta: 20 });
        const { targetHeading } = rig.session.autoflight.state;
        rig.run(20);
        expect(rig.route.following).toBe(false);
        expect(rig.session.autoflight.state.autopilot).toBe(true);
        expect(rig.session.autoflight.state.targetHeading).toBe(targetHeading);
        rig.session.toggleAutopilot();
        expect(rig.session.autoflight.state.autopilot).toBe(false);
        rig.session.toggleAutopilot();
        expect(rig.route.following).toBe(true);
        expect(rig.arrive()).toBe(true);
    });

    it("keeps heading and altitude when the destination is cancelled", () => {
        const rig = new RouteRig("a320");
        rig.route.setAirport(airport("west"), rig.state);
        rig.takeOff().run(200);
        const { altitude, heading } = rig.state;
        rig.route.clear(rig.state);
        rig.run(60);
        expect(rig.session.autoflight.state.autopilot).toBe(true);
        expect(Math.abs(rig.state.altitude - altitude)).toBeLessThan(150);
        expect(Math.abs(rig.state.heading - heading)).toBeLessThan(15);
    });

    it("lets the light aircraft plan a route but not fly it", () => {
        const rig = new RouteRig("c172", "freeFlight");
        expect(rig.route.setAirport(airport("harbor"), rig.state)).toBeNull();
        expect(rig.route.route?.target?.airport.id).toBe("harbor");
        expect(rig.session.toggleAutopilot()).toBe(false);
        expect(rig.route.following).toBe(false);
        rig.run(1);
        expect(rig.session.coaching.message).toMatch(
            /^飞往沧海国际机场.*航向 \d{3}，高度 \d+ 英尺/
        );
    });
});

describe("destinations", () => {
    it("refuses short runways, small aprons and gliders", () => {
        const allowed = (id: keyof typeof AIRCRAFT_SPECS) =>
            AIRPORTS.filter((place) => !landingRefusal(AIRCRAFT_SPECS[id], place)).map(
                (place) => place.id
            );
        expect(allowed("a380")).toEqual(["harbor", "west", "east"]);
        expect(allowed("b747")).toEqual(["harbor", "west", "east"]);
        expect(allowed("a320")).toEqual(["harbor", "west", "east", "north"]);
        expect(allowed("kingair350")).toHaveLength(AIRPORTS.length);
        const rig = new RouteRig("a380");
        expect(rig.route.setAirport(airport("valley"), rig.state)).toMatch("跑道只有 1000 米");
        expect(rig.route.destination).toBeNull();
        const glider = new RouteRig("ask21", "winch");
        expect(glider.route.setAirport(airport("home"), glider.state)).toMatch("滑翔机");
    });

    it("lands at the mountain airport from the open end of the valley only", () => {
        const rig = new RouteRig("kingair350", "freeFlight");
        rig.route.setAirport(airport("valley"), rig.state);
        expect(rig.route.route?.target?.end.designator).toBe("34");
    });
});
