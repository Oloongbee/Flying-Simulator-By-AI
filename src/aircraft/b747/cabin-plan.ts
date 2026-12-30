/** 747-400: the flight deck opens into the upper deck; stairs at its aft end lead down. */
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

const UPPER = 2.63;
const MAIN = -0.25;
const COCKPIT_AFT = -27.3;
const PITCH = 0.82;
/** Centre of the main deck aisles. */
const AISLE = 1.21;

const SIDES: SeatColumn[] = [
    { x: -2.185, letters: "ABC" },
    { x: 2.185, letters: "HJK" },
];
const CENTRE: SeatColumn[] = [{ x: 0, letters: "DEFG" }];

const stairs: Stairs = {
    low: { z: -10.8, floor: MAIN },
    high: { z: -14.2, floor: UPPER },
    enclosed: true,
};

const upper: DeckPlan = {
    name: "上层",
    floor: UPPER,
    ceilings: [
        { until: -24.95, height: 4.55 },
        { until: Infinity, height: 4.62 },
    ],
    front: COCKPIT_AFT,
    aft: -10.6,
    walls: { front: false, aft: true },
    windowHeight: 0.92,
    windows: { first: -24.4, pitch: 0.54 },
    doors: [-13.2],
    sections: [
        {
            first: -24.2,
            startRow: 1,
            rows: 11,
            pitch: 0.84,
            columns: [
                { x: -0.975, letters: "ABC" },
                { x: 0.975, letters: "HJK" },
            ],
        },
    ],
    units: [
        { kind: "lavatory", left: -2.1, right: -0.42, front: -27.22, aft: -26.0, face: "right" },
        { kind: "galley", left: 0.42, right: 2.1, front: -27.22, aft: -26.0, face: "left" },
    ],
    partitions: [{ z: -24.95, inner: 0.36 }],
    bins: { inner: 0.76, outer: 1.95, base: 1.38, sides: [[-24.9, -15.3]], centre: [] },
    vinyl: [[COCKPIT_AFT, -24.95]],
    zones: [
        { front: COCKPIT_AFT, aft: -24.95, name: "前厅" },
        { front: -15.3, aft: -10, name: "楼梯口" },
    ],
};

const main: DeckPlan = {
    name: "主舱",
    floor: MAIN,
    ceilings: [{ until: Infinity, height: 2.15 }],
    front: -26.6,
    aft: 24.2,
    walls: { front: true, aft: true },
    windowHeight: 1.06,
    windows: { first: -24, pitch: 0.54 },
    doors: [-25.2, -15.6, -3.6, 8.4, 20],
    sections: [
        { first: -23.7, startRow: 20, rows: 8, pitch: PITCH, columns: [...SIDES, ...CENTRE] },
        { first: -14, startRow: 30, rows: 12, pitch: PITCH, columns: SIDES },
        { first: -9.08, startRow: 36, rows: 6, pitch: PITCH, columns: CENTRE },
        { first: -2.2, startRow: 43, rows: 12, pitch: PITCH, columns: SIDES },
        { first: -0.56, startRow: 45, rows: 10, pitch: PITCH, columns: CENTRE },
        { first: 9.7, startRow: 56, rows: 11, pitch: PITCH, columns: SIDES },
        { first: 11.34, startRow: 58, rows: 9, pitch: PITCH, columns: CENTRE },
        {
            first: 21.4,
            startRow: 68,
            rows: 2,
            pitch: PITCH,
            columns: [{ x: -1.95, letters: "BC" }, ...CENTRE, { x: 1.95, letters: "HJ" }],
        },
    ],
    units: [
        { kind: "galley", left: -1.75, right: 1.75, front: -26.55, aft: -26.05, face: "aft" },
        { kind: "lavatory", left: -0.94, right: 0.94, front: -17.4, aft: -16.4, face: "aft" },
        { kind: "lavatory", left: -0.94, right: 0.94, front: -2.8, aft: -1.75, face: "front" },
        { kind: "galley", left: -0.94, right: 0.94, front: 9.25, aft: 10.4, face: "front" },
        { kind: "galley", left: -1.75, right: 1.75, front: 23.45, aft: 24.15, face: "front" },
    ],
    partitions: [-24.35, -14.62, -2.82, 9.08].map((z) => ({ z, inner: 1.48 })),
    bins: {
        inner: 1.72,
        outer: 3.1,
        base: 1.6,
        sides: [
            [-24.3, -16.8],
            [-14.6, -4.6],
            [-2.8, 7.2],
            [9.1, 18.3],
        ],
        centre: [
            [-24.2, -17.5],
            [-9.5, -4.6],
            [-1.6, 7.2],
            [10.5, 18.3],
        ],
    },
    vinyl: [
        [-26.6, -24.35],
        [-16.4, -14.62],
        [-4.5, -2.82],
        [7.3, 9.08],
        [18.6, 21.0],
        [22.8, 24.2],
    ],
    zones: [
        { front: -27, aft: -24.35, name: " 1 号门" },
        { front: -16.4, aft: -14.62, name: " 2 号门" },
        { front: -4.5, aft: -2.82, name: " 3 号门" },
        { front: 7.3, aft: 9.08, name: " 4 号门" },
        { front: 18.6, aft: 21, name: " 5 号门" },
        { front: 22.8, aft: 25, name: "后厨房" },
    ],
};

export const B747_CABIN: CabinPlan = {
    fuselage: FUSELAGE,
    cockpit: { aft: COCKPIT_AFT, floor: UPPER },
    decks: [upper, main],
    stairs: [stairs],
    seat: { x: 0, y: UPPER, z: -27.56 },
    areas: [
        across(0.55, -27.62, -27.52, UPPER),
        aisle(0, -27.62, -26.8, UPPER),
        across(0.2, -26.9, -25.6, UPPER),
        across(1.7, -25.78, -25.2, UPPER),
        aisle(0, -25.3, -14.4, UPPER),
        across(1.4, -15.0, -14.45, UPPER),
        across(0.26, -14.5, -14.2, UPPER),
        stairArea(stairs),
        across(0.26, -10.8, -10.4, MAIN),
        across(1.31, -10.55, -9.85, MAIN),
        aisle(-AISLE, -25.4, 23.1, MAIN),
        aisle(AISLE, -25.4, 23.1, MAIN),
        across(2.5, -25.7, -24.65, MAIN),
        across(2.5, -16.15, -14.95, MAIN),
        across(2.5, -4.25, -3.1, MAIN),
        across(2.5, 7.8, 9.0, MAIN),
        across(2.2, 19.3, 20.6, MAIN),
        across(1.31, 22.85, 23.15, MAIN),
    ],
    engines: -2,
    colours: { seat: 0x243f70, headrest: 0x5c9ad2, carpet: 0x2b3850 },
};
