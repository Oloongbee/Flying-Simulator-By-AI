/** The aircraft cards of the main menu. */
import { AIRCRAFT_ORDER, AIRCRAFT_SPECS } from "../core/aircraft-specs";
import type { AircraftId } from "../core/types";
import { button, element } from "./dom";

const tonnes = (kilograms: number) =>
    kilograms < 10000
        ? `${(kilograms / 1000).toFixed(1)} 吨`
        : `${Math.round(kilograms / 1000)} 吨`;

export function aircraftCards(selected: AircraftId, choose: (id: AircraftId) => void): HTMLElement {
    const cards = element("div", "cards aircraft");
    for (const id of AIRCRAFT_ORDER) {
        const spec = AIRCRAFT_SPECS[id];
        const className = id === selected ? "card selected" : "card";
        const card = button("", () => id !== selected && choose(id), className);
        card.setAttribute("aria-pressed", String(id === selected));
        card.append(
            element("strong", "", spec.name),
            element("em", "", spec.category),
            element("span", "", spec.summary),
            element(
                "small",
                "",
                `翼展 ${spec.wingSpan} 米 · ${tonnes(spec.typicalMass)} · 进近 ${spec.speeds.final} 节`
            )
        );
        cards.append(card);
    }
    return cards;
}
