/** F-16C cockpit: reclined single seat under the bubble, side stick and head-up display. */
import { Group, Vector3 } from "three";
import { AIRCRAFT_SPECS } from "../../core/aircraft-specs";
import type { Cockpit } from "../../core/types";
import type { CockpitOptions } from "../cockpit-options";
import { Deck } from "../flightdeck/deck";
import { createDeckLighting } from "../flightdeck/lighting";
import { createConsoles } from "./cockpit-consoles";
import { createGlareshield, createInstrumentPanel } from "./cockpit-panel";
import { createSeat, createTub } from "./cockpit-shell";

export function createCockpit(options: CockpitOptions): Cockpit {
    const eye = AIRCRAFT_SPECS.f16.eyePosition;
    const deck = new Deck({
        panel: 0x5d656e,
        wall: 0x565d65,
        ceiling: 0x60676f,
        seat: 0x4a5340,
        face: "#3a3f45",
    });
    createTub(deck);
    createSeat(deck);
    createGlareshield(deck, eye.y, eye.z);
    createInstrumentPanel(deck, options);
    createConsoles(deck);
    createDeckLighting(deck);
    deck.finish();

    const group = new Group();
    group.name = "cockpit";
    deck.group.position.copy(eye);
    group.add(deck.group);
    return {
        group,
        eyePosition: new Vector3().copy(eye),
        controls: deck.controls,
        update(update) {
            for (let i = 0; i < deck.updaters.length; i++) deck.updaters[i](update);
        },
    };
}
