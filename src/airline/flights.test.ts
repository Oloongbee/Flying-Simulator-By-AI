import { describe, expect, it } from "vitest";
import { AIRCRAFT_SPECS } from "../core/aircraft-specs";
import { airport, RouteRig, world } from "../route/flight-rig";
import { landingRefusal } from "../route/suitability";
import { AIRPORTS } from "../world/layout";
import { AirlineFlight } from "./flight";
import { drawJobs, ferryJob, type Job } from "./jobs";
import { AIRPORT_PRICES, type PlaneType } from "./prices";
import { settle } from "./settlement";

const terrain = world.sampler;

function begin(job: Job, difficulty: "standard" | "realistic" = "standard") {
    const { timeOfDay, weather, sky, seed } = job;
    const leg = { from: airport(job.from), to: airport(job.to) };
    const options = { timeOfDay, weather, sky, seed, leg, difficulty };
    const rig = new RouteRig(job.plane, "transfer", options);
    const flight = new AirlineFlight(job, rig.session);
    // The game counts after every step.
    const { session } = rig;
    const step = session.tick.bind(session);
    session.tick = (delta, keys, pad, pace) => {
        step(delta, keys, pad, pace);
        flight.tick(delta);
    };
    expect(rig.route.setAirport(leg.to, rig.state)).toBeNull();
    return { rig, flight };
}

const starts = (["kingair350", "a320", "b747", "a380"] as const).flatMap((plane) =>
    AIRPORTS.filter((field) => !landingRefusal(AIRCRAFT_SPECS[plane], field)).map(
        ({ id }) => [plane, id] as const
    )
);

describe("flying for the company", () => {
    it.each(starts)("%s leaves %s and gets paid at the destination", (plane, from) => {
        const seed = plane.length * 31 + from.length;
        const jobs = drawJobs({ plane, from, terrain }, Object.keys(AIRPORT_PRICES), seed);
        for (const job of jobs.slice(0, 2)) {
            const { rig, flight } = begin(job);
            const label = `${job.kind} ${from}-${job.to} seed ${seed}`;
            rig.takeOff();
            const done = rig.run(1800, () => flight.outcome() !== null);
            expect(rig.state.crashed, label).toBeNull();
            expect(done, label).toBe(true);
            const outcome = flight.outcome()!;
            expect(outcome, label).toMatchObject({ kind: "landed", at: job.to, automatic: true });
            if (outcome.kind !== "landed") return;
            expect(outcome.grade, label).not.toBe("需要练习");
            // Arriving in time is possible, without minutes to spare on an express flight.
            const late = outcome.seconds - job.planned;
            expect(late, label).toBeLessThan(job.kind === "express" ? 60 : 30);
            expect(late, label).toBeGreaterThan(-420);
            const { net } = settle(job, outcome);
            expect(net, label).toBeGreaterThan(job.pay * 0.4);
            expect(net, label).toBeLessThan(job.pay * 1.1);
        }
    });

    it("starts the Cessna at the runway that leads out of the valley", () => {
        const place = { plane: "c172" as PlaneType, from: "valley", terrain };
        const { rig, flight } = begin(ferryJob(place, "home", 1)!, "realistic");
        expect(rig.session.setup.departure.end.designator).toBe("16");
        expect(rig.state.heading).toBeCloseTo(160, 0);
        rig.run(20);
        expect(flight.seconds).toBe(0);
        expect(flight.outcome()).toBeNull();
        expect(flight.label).toContain("青屿");
    });

    it("counts a stop in the fields as a cancellation", () => {
        const place = { plane: "c172" as PlaneType, from: "home", terrain };
        const { rig, flight } = begin(ferryJob(place, "valley", 1)!);
        const { state, session } = rig;
        session.model.resetInAir({
            position: state.position.clone().set(3000, 0, 9000),
            heading: 90,
            airspeedKnots: 60,
            engineRunning: true,
            flaps: 0,
            gearDown: true,
            throttle: 0,
        });
        Object.defineProperty(session.tracker, "landed", { value: true });
        Object.assign(state, { onGround: true, groundSpeed: 0 });
        expect(flight.outcome()).toEqual({ kind: "cancelled", stranded: true });
    });
});
