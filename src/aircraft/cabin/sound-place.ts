/** What can be heard where: engines, airflow along the wall, voices. */
import type { FloorPoint, SoundPlace } from "../../core/types";
import { stationAt } from "../airliner/body";
import type { CabinPlan } from "./plan";

const clamp = (value: number) => Math.max(0, Math.min(1, value));

export function soundPlace(plan: CabinPlan, { x, y, z }: FloorPoint): SoundPlace {
    const aft = Math.max(...plan.decks.map((deck) => deck.aft));
    const half = stationAt(plan.fuselage, z)[1];
    const distance = Math.abs(z - plan.engines);
    const inCabin = clamp((z - plan.cockpit.aft) / 3);
    const deck = plan.decks.find(({ floor }) => Math.abs(floor - y) < 0.3) ?? plan.decks[0];
    const seated = deck.sections.some(
        ({ first, rows, pitch }) => z > first - 2 && z < first + rows * pitch + 1
    );
    return {
        engines: clamp(1 - distance / 14),
        behind: clamp((z - plan.engines) / (aft - plan.engines)),
        wall: clamp((Math.abs(x) - half * 0.35) / (half * 0.45)),
        side: Math.max(-1, Math.min(1, x / (half * 0.7))),
        company: inCabin * (seated ? 1 : 0.45),
    };
}
