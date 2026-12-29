/** Airbus A320 flight deck with glass displays and side sticks, in the body frame. */
import { Group, Vector3 } from "three";
import { AIRCRAFT_SPECS } from "../../core/aircraft-specs";
import type { Cockpit } from "../../core/types";
import type { CockpitOptions } from "../cockpit-options";
import { Deck } from "../flightdeck/deck";
import { createDeckLighting } from "../flightdeck/lighting";
import { createOverhead } from "../flightdeck/overhead";
import { createPedals } from "../flightdeck/pedals";
import { createSeats } from "../flightdeck/seats";
import { createShell, ShellSpec } from "../flightdeck/shell";
import { lightDeck } from "../flightdeck/window-light";
import { createCabin } from "../cabin";
import { A320_CABIN } from "./cabin-plan";
import { createGlareshieldPanel } from "./cockpit-glareshield";
import { createMainPanel } from "./cockpit-main";
import { createPedestal } from "./cockpit-pedestal";
import { createSideConsoles } from "./cockpit-sidestick";

const FLOOR = -1.22;

const SHELL: ShellSpec = {
    sill: [
        [0, -0.33, -1.25],
        [1.02, -0.33, -0.85],
        [1.24, -0.3, -0.22],
        [1.28, -0.22, 0.42],
        [1.28, -0.22, 0.8],
    ],
    top: [
        [0, 0.33, -0.72],
        [0.84, 0.33, -0.47],
        [1.07, 0.35, -0.02],
        [1.12, 0.3, 0.44],
        [1.12, 0.3, 0.8],
    ],
    windows: 3,
    frame: 0.062,
    floor: FLOOR,
    roof: 0.7,
    aft: 0.8,
    doorway: true,
};

export function createCockpit(options: CockpitOptions): Cockpit {
    const eye = AIRCRAFT_SPECS.a320.eyePosition.clone();
    const eyeOffset = -eye.x;
    const deck = new Deck({
        panel: 0x66788c,
        wall: 0x8b919a,
        ceiling: 0x9aa0a8,
        seat: 0x39465a,
        face: "#5d6e83",
    });
    createShell(deck, SHELL);
    createGlareshieldPanel(deck, SHELL.sill);
    createMainPanel(deck, options);
    createPedestal(deck, options, FLOOR);
    createSideConsoles(deck, FLOOR);
    createOverhead(deck, {
        front: [0.4, -0.6],
        aft: [0.62, 0.34],
        width: 0.74,
        sections: [
            { title: "FUEL", buttons: ["L 1", "L 2", "CTR", "R 1", "R 2"] },
            { title: "HYD", buttons: ["ENG 1", "PTU", "ENG 2"] },
            { title: "AIR COND", buttons: ["PACK 1", "BLEED", "PACK 2"] },
            { title: "ANTI ICE", buttons: ["WING", "ENG 1", "ENG 2"] },
            { title: "APU", buttons: ["MASTER", "START", "BLEED"] },
            { title: "CABIN PRESS", buttons: ["MODE", "DITCH"] },
            { title: "ADIRS", buttons: ["IR 1", "IR 3", "IR 2"] },
            { title: "FLT CTL", buttons: ["ELAC 1", "SEC 1", "FAC 1"] },
            { title: "SIGNS", buttons: ["BELTS", "NO SMK", "EMER"] },
            { title: "EVAC", buttons: ["CMD", "HORN"] },
            { title: "FIRE", buttons: ["ENG 1", "APU", "ENG 2"] },
            { title: "OXYGEN", buttons: ["CREW", "MASK"] },
        ],
    });
    createSeats(deck, FLOOR, eyeOffset);
    createPedals(deck, FLOOR, eyeOffset);
    const lights = createDeckLighting(deck);
    deck.finish();

    const group = new Group();
    group.name = "cockpit";
    deck.group.position.set(0, eye.y, eye.z);
    lightDeck(deck, SHELL);
    const { group: interior, cabin } = createCabin(deck, lights, deck.group.position, A320_CABIN);
    group.add(deck.group, interior);
    return {
        group,
        eyePosition: new Vector3().copy(eye),
        controls: deck.controls,
        cabin,
        update(update) {
            for (let i = 0; i < deck.updaters.length; i++) deck.updaters[i](update);
        },
    };
}
