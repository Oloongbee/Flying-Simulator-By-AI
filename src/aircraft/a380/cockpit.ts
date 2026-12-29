/** Airbus A380 flight deck: the A320 parts around a wider cab with eight portrait screens. */
import { Group, Vector3 } from "three";
import { AIRCRAFT_SPECS } from "../../core/aircraft-specs";
import type { Cockpit } from "../../core/types";
import { createCabin } from "../cabin";
import type { CockpitOptions } from "../cockpit-options";
import { Deck } from "../flightdeck/deck";
import { createDeckLighting } from "../flightdeck/lighting";
import { createOverhead } from "../flightdeck/overhead";
import { createPedals } from "../flightdeck/pedals";
import { createSeats } from "../flightdeck/seats";
import { createShell, ShellSpec } from "../flightdeck/shell";
import { lightDeck } from "../flightdeck/window-light";
import { createGlareshieldPanel } from "../a320/cockpit-glareshield";
import { createSideConsoles } from "../a320/cockpit-sidestick";
import { box } from "../cockpit/geometry";
import { A380_CABIN } from "./cabin-plan";
import { createMainPanel } from "./cockpit-main";
import { createPedestal } from "./cockpit-pedestal";

const FLOOR = -1.3;

/** Wider and taller than the narrow body, with flatter, lower side windows. */
const SHELL: ShellSpec = {
    sill: [
        [0, -0.35, -1.3],
        [1.2, -0.35, -0.9],
        [1.52, -0.31, -0.22],
        [1.58, -0.22, 0.45],
        [1.58, -0.22, 1.05],
    ],
    top: [
        [0, 0.36, -0.8],
        [1.02, 0.36, -0.53],
        [1.32, 0.37, -0.04],
        [1.4, 0.31, 0.46],
        [1.4, 0.31, 1.05],
    ],
    windows: 3,
    frame: 0.072,
    floor: FLOOR,
    doorway: true,
    roof: 0.86,
    aft: 1.05,
};

export function createCockpit(options: CockpitOptions): Cockpit {
    const eye = AIRCRAFT_SPECS.a380.eyePosition.clone();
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
    // Ledges between the side consoles and the wider cab wall.
    for (const side of [-1, 1]) {
        deck.batch.add(box(0.3, -0.6 - FLOOR, 1.2, 0.02), deck.materials.panel, [
            side * 1.37,
            (FLOOR - 0.6) / 2,
            0.1,
        ]);
    }
    createOverhead(deck, {
        front: [0.46, -0.64],
        aft: [0.76, 0.34],
        width: 0.8,
        sections: [
            { title: "FUEL", buttons: ["FEED 1", "FEED 2", "FEED 3", "FEED 4"] },
            { title: "HYD", buttons: ["ENG 1", "ENG 2", "ENG 3", "ENG 4"] },
            { title: "AIR COND", buttons: ["PACK 1", "BLEED", "PACK 2"] },
            { title: "ANTI ICE", buttons: ["WING", "ENG 1-2", "ENG 3-4"] },
            { title: "APU", buttons: ["MASTER", "START", "BLEED"] },
            { title: "CABIN PRESS", buttons: ["MODE", "DITCH"] },
            { title: "ADIRS", buttons: ["IR 1", "IR 3", "IR 2"] },
            { title: "FLT CTL", buttons: ["ELAC 1", "SEC 1", "FAC 1"] },
            { title: "SIGNS", buttons: ["BELTS", "NO SMK", "EMER"] },
            { title: "EVAC", buttons: ["CMD", "HORN"] },
            { title: "FIRE", buttons: ["ENG 1", "ENG 2", "ENG 3", "ENG 4"] },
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
    const { group: interior, cabin } = createCabin(deck, lights, deck.group.position, A380_CABIN);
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
