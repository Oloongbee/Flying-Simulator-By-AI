import { describe, expect, it } from "vitest";
import type { AircraftId } from "../core/types";
import { headingDifference, pointOnRunway } from "../game/runway";
import { surfaceAt } from "../world/scenery/airfield";
import { createTerrainData } from "../world/terrain-data";
import { FIELD_PLANS } from "./field-plan";
import { Mover } from "./mover";
import { calmSide } from "./side";

const STEP = 1 / 20;
const terrain = createTerrainData();
const cases = FIELD_PLANS.flatMap((plan) =>
    plan.airport.ends.flatMap((end) =>
        plan.stands.flatMap((stand, number) =>
            stand.types.map(
                (type) =>
                    [
                        `${type} ${plan.airport.id} ${end.designator} ${number}`,
                        plan,
                        end,
                        stand,
                        type,
                    ] as const
            )
        )
    )
);

describe.each(cases)("%s", (_, plan, end, stand, type: AircraftId) => {
    const create = () =>
        new Mover({
            plan,
            stand,
            end,
            type,
            callsign: "",
            side: calmSide(plan.airport, end, terrain.heightAt),
            heightAt: terrain.heightAt,
        });
    /** Runs until `done` and watches that nothing jumps and all rolling is on pavement. */
    const run = (mover: Mover, done: () => boolean) => {
        const { state } = mover;
        let time = 0;
        const last = state.position.clone();
        let heading = state.heading;
        while (!done() && time < 1500) {
            const { leg } = mover;
            mover.update(STEP);
            time += STEP;
            expect(state.position.distanceTo(last)).toBeLessThan(140 * STEP + 0.5);
            if (leg === mover.leg && leg !== "gone") {
                expect(Math.abs(headingDifference(heading, state.heading))).toBeLessThan(3);
            }
            const { x, z } = state.position;
            if (state.onGround)
                expect(["runway", "taxiway"]).toContain(surfaceAt(x, z) ?? terrain.surfaceAt(x, z));
            else if (mover.height > 200) {
                expect(state.position.y - terrain.heightAt(x, z)).toBeGreaterThan(60);
            }
            last.copy(state.position);
            heading = state.heading;
        }
        expect(done()).toBe(true);
        return time;
    };

    it("goes from the stand to the hold line, waits, takes off and leaves", () => {
        const mover = create();
        mover.depart();
        expect(run(mover, () => mover.holding)).toBeLessThan(460);
        for (let i = 0; i < 100; i++) mover.update(STEP);
        expect(mover.holding).toBe(true);
        expect(mover.state.groundSpeed).toBe(0);
        mover.cleared = true;
        run(mover, () => mover.height > 100);
        const far = pointOnRunway(end, plan.airport.runwayLength, 0, 0);
        const start = pointOnRunway(end, 0, 0, 0);
        const flown = mover.state.position.distanceTo(start);
        expect(flown).toBeLessThan(far.distanceTo(start) + 1200);
        run(mover, () => mover.leg === "gone");
    });

    it("lands, leaves the runway and parks where it started", () => {
        const mover = create();
        const home = mover.state.position.clone();
        mover.beginIn();
        const seconds = run(mover, () => mover.vacated);
        expect(seconds).toBeLessThan(320);
        run(mover, () => mover.leg === "parked");
        expect(mover.state.position.distanceTo(home)).toBeLessThan(1.5);
    });
});
