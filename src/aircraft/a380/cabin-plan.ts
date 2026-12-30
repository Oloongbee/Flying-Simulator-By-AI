/** A380: the flight deck sits between the decks; steps lead down, then a flight leads up. */
import {
    across,
    aisle,
    stairArea,
    type CabinPlan,
    type DeckPlan,
    type SeatColumn,
    type Stairs,
} from "../cabin/plan";
import { FUSELAGE } from "./exterior";

const COCKPIT = 0.6;
const MAIN = -0.65;
const UPPER = 2.28;
const COCKPIT_AFT = -30.15;
const PITCH = 0.82;
/** Outer edge and centre of the aisles on both decks. */
const EDGE = 1.54;
const AISLE = 1.24;

const TRIPLES: SeatColumn[] = [
    { x: -2.245, letters: "ABC" },
    { x: 2.245, letters: "HJK" },
];
const PAIRS: SeatColumn[] = [
    { x: -2.01, letters: "AC" },
    { x: 2.01, letters: "HK" },
];
const CENTRE: SeatColumn[] = [{ x: 0, letters: "DEFG" }];

const steps: Stairs = {
    low: { z: -27.8, floor: MAIN },
    high: { z: -29.3, floor: COCKPIT },
    enclosed: false,
};
const flight: Stairs = {
    low: { z: -25.6, floor: MAIN },
    high: { z: -22, floor: UPPER },
    enclosed: true,
};

const main: DeckPlan = {
    name: "主舱",
    floor: MAIN,
    ceilings: [
        { until: -27.5, height: 2.6 },
        { until: Infinity, height: 1.95 },
    ],
    front: COCKPIT_AFT,
    aft: 22.6,
    walls: { front: false, aft: true },
    windowHeight: 1.08,
    windows: { first: -24.5, pitch: 0.56 },
    doors: [-26.5, -12, -2, 10, 21.5],
    sections: [
        { first: -24.9, startRow: 49, rows: 15, pitch: PITCH, columns: TRIPLES },
        { first: -19.98, startRow: 55, rows: 9, pitch: PITCH, columns: CENTRE },
        { first: -10.6, startRow: 65, rows: 10, pitch: PITCH, columns: TRIPLES },
        { first: -8.96, startRow: 67, rows: 8, pitch: PITCH, columns: CENTRE },
        { first: -0.6, startRow: 76, rows: 12, pitch: PITCH, columns: TRIPLES },
        { first: 1.04, startRow: 78, rows: 10, pitch: PITCH, columns: CENTRE },
        { first: 11.4, startRow: 89, rows: 10, pitch: PITCH, columns: TRIPLES },
        { first: 13.04, startRow: 91, rows: 8, pitch: PITCH, columns: CENTRE },
    ],
    units: [
        { kind: "plain", left: -3.1, right: -0.45, front: -30.1, aft: -27.5, face: "right" },
        { kind: "plain", left: 0.45, right: 3.1, front: -30.1, aft: -27.5, face: "left" },
        { kind: "lavatory", left: -0.94, right: 0.94, front: -21.55, aft: -20.6, face: "front" },
        { kind: "galley", left: -0.94, right: 0.94, front: -11.2, aft: -10.05, face: "front" },
        { kind: "lavatory", left: -0.94, right: 0.94, front: -1.2, aft: -0.05, face: "front" },
        { kind: "galley", left: -0.94, right: 0.94, front: 10.8, aft: 11.95, face: "front" },
        { kind: "lavatory", left: -2.85, right: -EDGE, front: 19.45, aft: 20.6, face: "right" },
        { kind: "lavatory", left: EDGE, right: 2.85, front: 19.45, aft: 20.6, face: "left" },
        { kind: "galley", left: -1.75, right: 1.75, front: 22.25, aft: 22.6, face: "front" },
    ],
    partitions: [-25.5, -11.2, -1.2, 10.8].map((z) => ({ z, inner: EDGE })),
    bins: {
        inner: 1.78,
        outer: 3.42,
        base: 1.62,
        sides: [
            [-25.4, -12.9],
            [-11.1, -2.8],
            [-1.1, 8.9],
            [10.9, 19.3],
        ],
        centre: [
            [-20.4, -12.9],
            [-9.9, -2.8],
            [0.1, 8.9],
            [12.1, 19.3],
        ],
    },
    vinyl: [
        [COCKPIT_AFT, -25.6],
        [-12.9, -11.2],
        [-2.8, -1.2],
        [8.9, 10.8],
        [19.3, 22.6],
    ],
    zones: [
        { front: COCKPIT_AFT, aft: -25.5, name: " 1 号门" },
        { front: -12.9, aft: -11.2, name: " 2 号门" },
        { front: -2.8, aft: -1.2, name: " 3 号门" },
        { front: 8.9, aft: 10.8, name: " 4 号门" },
        { front: 19.3, aft: 23, name: " 5 号门" },
    ],
};

const upper: DeckPlan = {
    name: "上层",
    floor: UPPER,
    ceilings: [{ until: Infinity, height: 4.6 }],
    front: -27.4,
    aft: 20.8,
    walls: { front: true, aft: true },
    windowHeight: 1.06,
    windows: { first: -27.5, pitch: 0.56 },
    doors: [-22.5, -13, 1, 12, 19.5],
    sections: [
        { first: -26.3, startRow: 1, rows: 4, pitch: PITCH, columns: PAIRS },
        { first: -21, startRow: 6, rows: 9, pitch: PITCH, columns: PAIRS },
        { first: -20.18, startRow: 7, rows: 8, pitch: PITCH, columns: CENTRE },
        { first: -11.7, startRow: 16, rows: 14, pitch: PITCH, columns: PAIRS },
        { first: -10.06, startRow: 18, rows: 12, pitch: PITCH, columns: CENTRE },
        { first: 2.3, startRow: 31, rows: 11, pitch: PITCH, columns: PAIRS },
        { first: 3.94, startRow: 33, rows: 9, pitch: PITCH, columns: CENTRE },
        { first: 13.3, startRow: 43, rows: 6, pitch: PITCH, columns: PAIRS },
        { first: 14.94, startRow: 45, rows: 4, pitch: PITCH, columns: CENTRE },
    ],
    units: [
        { kind: "galley", left: -0.94, right: 0.94, front: -27.35, aft: -26.6, face: "aft" },
        { kind: "lavatory", left: -0.94, right: 0.94, front: -12.3, aft: -11.15, face: "front" },
        { kind: "galley", left: -0.94, right: 0.94, front: 1.75, aft: 2.85, face: "front" },
        { kind: "lavatory", left: -0.94, right: 0.94, front: 12.75, aft: 13.85, face: "front" },
        { kind: "galley", left: -1.4, right: 1.4, front: 20.4, aft: 20.78, face: "front" },
    ],
    partitions: [-21.62, -12.35, 1.7, 12.7].map((z) => ({ z, inner: EDGE })),
    bins: {
        inner: 1.74,
        outer: 3.0,
        base: 1.55,
        sides: [
            [-27.3, -23.4],
            [-21.6, -14],
            [-12.3, -0.6],
            [1.75, 10.9],
            [12.75, 17.8],
        ],
        centre: [
            [-20.6, -14],
            [-11, -0.6],
            [3, 10.9],
            [14, 17.8],
        ],
    },
    vinyl: [
        [-23.3, -21.62],
        [-14, -12.35],
        [-0.5, 1.7],
        [11, 12.7],
        [18, 20.8],
    ],
    zones: [
        { front: -23.3, aft: -21.62, name: "楼梯口" },
        { front: -14, aft: -12.35, name: " 2 号门" },
        { front: -0.5, aft: 1.7, name: " 3 号门" },
        { front: 11, aft: 12.7, name: " 4 号门" },
        { front: 18, aft: 21, name: "后厨房" },
    ],
};

export const A380_CABIN: CabinPlan = {
    fuselage: FUSELAGE,
    cockpit: { aft: COCKPIT_AFT, floor: COCKPIT },
    decks: [main, upper],
    stairs: [steps, flight],
    seat: { x: 0, y: COCKPIT, z: -30.42 },
    areas: [
        across(0.6, -30.55, -30.38, COCKPIT),
        aisle(0, -30.55, -29.6, COCKPIT),
        across(0.18, -29.8, -29.3, COCKPIT),
        stairArea(steps),
        across(0.2, -27.8, -27.0, MAIN),
        across(2.7, -27.25, -25.8, MAIN),
        aisle(-AISLE, -26.5, 21.9, MAIN),
        aisle(AISLE, -26.5, 21.9, MAIN),
        across(2.7, -12.6, -11.45, MAIN),
        across(2.7, -2.55, -1.45, MAIN),
        across(2.7, 9.1, 10.55, MAIN),
        across(2.0, 20.85, 21.95, MAIN),
        // The flight starts at the forward doors and ends between the upper aisles.
        across(0.26, -26, -25.6, MAIN),
        stairArea(flight),
        across(0.26, -22, -21.6, UPPER),
        across(1.34, -21.85, -21.3, UPPER),
        aisle(-AISLE, -26.1, 20.1, UPPER),
        aisle(AISLE, -26.1, 20.1, UPPER),
        { left: -2.5, right: -1.14, front: -23.0, aft: -21.8, floor: UPPER },
        { left: 1.14, right: 2.5, front: -23.0, aft: -21.8, floor: UPPER },
        across(2.4, -13.65, -12.6, UPPER),
        across(2.4, -0.2, 1.45, UPPER),
        across(2.4, 11.3, 12.45, UPPER),
        across(2.0, 18.7, 20.1, UPPER),
    ],
    engines: -1,
    colours: { seat: 0x4b3166, headrest: 0xd98f33, carpet: 0x30263f },
};
