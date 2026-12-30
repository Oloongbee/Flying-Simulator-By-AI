/** A320: one aisle, 27 rows, galleys and lavatories at both ends. */
import { across, aisle, type CabinPlan, type DeckPlan } from "../cabin/plan";
import { FUSELAGE } from "./exterior";

const FLOOR = 0.03;
const COCKPIT_AFT = -13.5;

const deck: DeckPlan = {
    name: "客舱",
    floor: FLOOR,
    // The skin slopes down towards the flight deck, so the entrance has a lower flat ceiling.
    ceilings: [
        { until: -10.68, height: 1.93 },
        { until: Infinity, height: 2.08 },
    ],
    front: COCKPIT_AFT,
    aft: 13.7,
    walls: { front: false, aft: true },
    windowHeight: 0.94,
    windows: { first: -10.4, pitch: 0.533 },
    doors: [-11.35, 13.0],
    sections: [
        {
            first: -9.75,
            startRow: 1,
            rows: 27,
            pitch: 0.79,
            columns: [
                { x: -0.975, letters: "ABC" },
                { x: 0.975, letters: "DEF" },
            ],
        },
    ],
    units: [
        { kind: "lavatory", left: -1.6, right: -0.42, front: -13.42, aft: -12.2, face: "right" },
        { kind: "galley", left: 0.42, right: 1.6, front: -13.42, aft: -12.2, face: "left" },
        { kind: "lavatory", left: -1.6, right: -0.36, front: 11.42, aft: 12.35, face: "right" },
        { kind: "lavatory", left: 0.36, right: 1.6, front: 11.42, aft: 12.35, face: "left" },
        { kind: "galley", left: -0.98, right: 0.98, front: 13.38, aft: 13.7, face: "front" },
    ],
    partitions: [{ z: -10.68, inner: 0.36 }],
    bins: { inner: 0.76, outer: 1.78, base: 1.39, sides: [[-10.66, 11.4]], centre: [] },
    vinyl: [
        [COCKPIT_AFT, -10.68],
        [11.42, 13.7],
    ],
    zones: [
        { front: COCKPIT_AFT, aft: -10.68, name: "前登机门" },
        { front: 11.42, aft: 14, name: "后厨房" },
    ],
};

export const A320_CABIN: CabinPlan = {
    fuselage: FUSELAGE,
    cockpit: { aft: COCKPIT_AFT, floor: FLOOR },
    decks: [deck],
    stairs: [],
    seat: { x: 0, y: FLOOR, z: -13.76 },
    areas: [
        // Behind the pilots' seats, and through the door.
        across(0.55, -13.82, -13.72, FLOOR),
        aisle(0, -13.82, -13.0, FLOOR),
        across(0.2, -13.1, -11.8, FLOOR),
        across(1.25, -11.98, -10.92, FLOOR),
        aisle(0, -11.0, 12.7, FLOOR),
        across(0.9, 12.58, 13.1, FLOOR),
    ],
    engines: -3.2,
    colours: { seat: 0x1c4a66, headrest: 0x159a98, carpet: 0x25405a },
};
