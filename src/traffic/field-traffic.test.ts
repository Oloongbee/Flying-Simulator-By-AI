import { Vector3 } from "three";
import { describe, expect, it } from "vitest";
import { createTerrainData } from "../world/terrain-data";
import { AIRCRAFT_SPECS } from "../core/aircraft-specs";
import { pointOnRunway } from "../game/runway";
import { seededRandom } from "../game/random";
import { collide } from "./collision";
import { FIELD_PLANS } from "./field-plan";
import { FieldTraffic } from "./field-traffic";
import { Figure } from "./pose";

const STEP = 1 / 10;
const { heightAt } = createTerrainData();
const busy = FIELD_PLANS.filter(({ stands }) => stands.length > 0);
const cases = busy.flatMap((plan) =>
    plan.airport.ends.map((end) => [`${plan.airport.id} ${end.designator}`, plan, end] as const)
);

/** A player's aircraft that only stands or hangs somewhere. */
function placed(position: Vector3, onGround: boolean) {
    const { state } = new Figure("a320");
    state.position.copy(position);
    state.onGround = onGround;
    state.groundSpeed = onGround ? 0 : 140;
    return state;
}

describe.each(cases)("traffic at %s", (_, plan, end) => {
    const away = () => placed(plan.airport.center.clone().add(new Vector3(0, 3000, 8000)), false);
    const create = (state: ReturnType<typeof placed>, seed = 1) =>
        new FieldTraffic(plan, end, heightAt, seededRandom(seed), state);

    it("keeps moving for two hours, one at a time on the runway and never touching", () => {
        const state = away();
        const field = create(state);
        const count = { takeoff: 0, land: 0, goAround: 0 };
        field.onReport = ({ kind }) => count[kind]++;
        for (let time = 0; time < 7200; time += STEP) {
            field.update(state, STEP);
            const { movers } = field;
            expect(movers.filter((mover) => mover.onRunway).length).toBeLessThan(2);
            for (const first of movers) {
                for (const second of movers) {
                    if (first === second) continue;
                    const hit = collide(first.state, first.spec, second.state, second.spec);
                    expect(hit).toBe(false);
                }
            }
        }
        expect(count.goAround).toBe(0);
        expect(count.takeoff).toBeGreaterThan(7);
        expect(count.land).toBeGreaterThan(7);
    });

    it("stays off the runway while the player stands on it", () => {
        const state = placed(pointOnRunway(end, 30, 0, 4), true);
        const field = create(state);
        for (let time = 0; time < 2400; time += STEP) {
            field.update(state, STEP);
            expect(field.movers.some((mover) => mover.onRunway && mover.height < 30)).toBe(false);
        }
    });

    it("lets the player land first", () => {
        const speed = 72;
        for (let begin = 9000; begin <= 24000; begin += 3000) {
            const state = away();
            const field = create(state, begin);
            // Some traffic first, then a player who turns up on the final approach.
            for (let time = 0; time < 300 + begin / 40; time += STEP) field.update(state, STEP);
            state.heading = state.track = end.heading;
            for (let left = begin; left > -1500; left -= speed * STEP) {
                state.position.copy(pointOnRunway(end, -left, 0, Math.max(3, left * 0.052)));
                state.onGround = left < 0;
                field.update(state, STEP);
                if (left > 900) continue;
                expect(field.movers.filter((mover) => mover.onRunway)).toHaveLength(0);
            }
        }
    });
});

it("notices a touch of wing and tail, not a pass above", () => {
    const first = new Figure("a320").state;
    const second = new Figure("a320").state;
    const spec = AIRCRAFT_SPECS.a320;
    second.position.x = 17;
    second.position.z = 2;
    expect(collide(first, spec, second, spec)).toBe(true);
    second.position.y += 12;
    expect(collide(first, spec, second, spec)).toBe(false);
    second.position.y -= 12;
    second.position.x = 45;
    expect(collide(first, spec, second, spec)).toBe(false);
});
