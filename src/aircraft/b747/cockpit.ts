/** Boeing 747-400 flight deck with glass displays and control columns, in the body frame. */
import { Group, Vector3 } from "three";
import { AIRCRAFT_SPECS } from "../../core/aircraft-specs";
import type { Cockpit } from "../../core/types";
import { createCabin } from "../cabin";
import type { CockpitOptions } from "../cockpit-options";
import { box } from "../cockpit/geometry";
import { Deck } from "../flightdeck/deck";
import { createDeckLighting } from "../flightdeck/lighting";
import { createOverhead } from "../flightdeck/overhead";
import { createPedals, createTillers } from "../flightdeck/pedals";
import { createSeats } from "../flightdeck/seats";
import { createShell, ShellSpec } from "../flightdeck/shell";
import { lightDeck } from "../flightdeck/window-light";
import { createGlareshieldPanel } from "./cockpit-glareshield";
import { B747_CABIN } from "./cabin-plan";
import { createMainPanel } from "./cockpit-main";
import { createPedestal } from "./cockpit-pedestal";
import { createYokes } from "./cockpit-yokes";

const FLOOR = -1.22;

const SHELL: ShellSpec = {
    sill: [
        [0, -0.33, -1.25],
        [0.94, -0.33, -0.9],
        [1.22, -0.29, -0.36],
        [1.3, -0.23, 0.26],
        [1.32, -0.23, 0.9],
    ],
    top: [
        [0, 0.32, -0.74],
        [0.76, 0.33, -0.54],
        [1.04, 0.34, -0.12],
        [1.13, 0.3, 0.28],
        [1.15, 0.3, 0.9],
    ],
    windows: 3,
    frame: 0.046,
    floor: FLOOR,
    doorway: true,
    roof: 0.72,
    aft: 0.9,
};

export function createCockpit(options: CockpitOptions): Cockpit {
    const eye = AIRCRAFT_SPECS.b747.eyePosition.clone();
    const eyeOffset = -eye.x;
    const deck = new Deck({
        panel: 0x827565,
        wall: 0xa39784,
        ceiling: 0xb4aa98,
        seat: 0x8a7354,
        face: "#776b5c",
    });
    createShell(deck, SHELL);
    createGlareshieldPanel(deck, SHELL.sill);
    createMainPanel(deck, options);
    createPedestal(deck, options, FLOOR);
    createYokes(deck, FLOOR, eyeOffset);
    // Side consoles with the nose wheel tillers.
    for (const side of [-1, 1]) {
        deck.batch.add(box(0.3, -0.6 - FLOOR, 1.05, 0.02), deck.materials.panel, [
            side * 1.11,
            (-0.6 + FLOOR) / 2,
            0.02,
        ]);
        deck.batch.add(box(0.24, 0.012, 0.42), deck.materials.plastic, [side * 1.11, -0.6, 0.2]);
        deck.batch.add(box(0.11, 0.05, 0.28), deck.materials.seat, [side * 0.99, -0.55, 0.1]);
    }
    createTillers(deck, [
        [-1.05, -0.585, -0.36],
        [1.05, -0.585, -0.36],
    ]);
    createOverhead(deck, {
        front: [0.4, -0.62],
        aft: [0.64, 0.42],
        width: 0.76,
        sections: [
            { title: "IRS", buttons: ["L", "C", "R"] },
            { title: "ELECTRICAL", buttons: ["GEN 1", "GEN 2", "GEN 3", "GEN 4"] },
            { title: "APU", buttons: ["BAT", "STBY", "APU"] },
            { title: "HYD", buttons: ["SYS 1", "SYS 2", "SYS 3", "SYS 4"] },
            { title: "FUEL JETTISON", buttons: ["L", "ARM", "R"] },
            { title: "FUEL", buttons: ["XFEED 1", "XFEED 2", "XFEED 3", "XFEED 4"] },
            { title: "ENGINE", buttons: ["EEC 1", "EEC 2", "EEC 3", "EEC 4"] },
            { title: "ANTI-ICE", buttons: ["NAC 1", "NAC 2", "WING"] },
            { title: "AIR", buttons: ["PACK 1", "PACK 2", "PACK 3"] },
            { title: "PRESS", buttons: ["AUTO", "MAN"] },
            { title: "YAW DAMPER", buttons: ["UPR", "LWR"] },
            { title: "SIGNS", buttons: ["BELTS", "SMOKING"] },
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
    const { group: interior, cabin } = createCabin(deck, lights, deck.group.position, B747_CABIN);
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
