/** A320 cabin floor plan: stations in the body frame (metres, +z aft, +x right). */
import type { FloorPoint, WalkArea } from "../../../core/types";
import { stationAt } from "../../airliner/body";
import { FUSELAGE } from "../exterior";

export const FLOOR = 0.03;
/** Rear wall of the flight deck and the aft galley wall. */
export const FRONT = -13.5;
export const AFT = 13.7;
export const DOORS = [-11.35, 13.0];
export const ROWS = 27;
export const FIRST_ROW = -9.75;
export const PITCH = 0.79;
export const SEAT_WIDTH = 0.47;
/** Clear half width between the aisle armrests. */
export const AISLE = 0.27;
/** Partitions ahead of the first and behind the last row. */
export const PARTITIONS = [-10.68, 11.42];
/** Lavatory and galley blocks either side of the corridor behind the flight deck. */
export const FORWARD_BLOCK = { front: -13.42, aft: -12.2, inner: 0.42 };
export const AFT_BLOCK = { front: 11.42, aft: 12.35, inner: 0.36 };

/** Same stations as the windows painted on the outside. */
export const WINDOW_PITCH = 0.533;
export const WINDOWS = Array.from({ length: 43 }, (_, i) => -10.4 + i * WINDOW_PITCH).filter(
    (z) => z < AFT_BLOCK.front - 0.2
);

const LINING = 0.09;

/** Distance from the centre line to the wall lining at a height. */
export function wallAt(z: number, y: number): number {
    const [, half, top, bottom, widest] = stationAt(FUSELAGE, z);
    const part = y > widest ? (y - widest) / (top - widest) : (widest - y) / (widest - bottom);
    return half * Math.sqrt(Math.max(0, 1 - part * part)) - LINING;
}

export function ceilingAt(z: number): number {
    // The skin slopes down towards the flight deck, so the entrance has a lower flat ceiling.
    return z < PARTITIONS[0] ? 1.93 : 2.08;
}

export const rowStation = (row: number) => FIRST_ROW + row * PITCH;

export const SEAT: FloorPoint = { x: 0, z: -13.76 };

export const AREAS: WalkArea[] = [
    // Behind the pilots' seats, and through the door.
    { left: -0.55, right: 0.55, front: -13.82, aft: -13.72 },
    { left: -0.1, right: 0.1, front: -13.82, aft: -13.0 },
    { left: -0.2, right: 0.2, front: -13.1, aft: -11.8 },
    // Entrance between the forward doors.
    { left: -1.25, right: 1.25, front: -11.98, aft: -10.92 },
    { left: -0.1, right: 0.1, front: -11.0, aft: 12.7 },
    // Aft doors and galley.
    { left: -0.9, right: 0.9, front: 12.58, aft: 13.1 },
];

export function placeName({ z }: FloorPoint): string {
    if (z < FRONT) return "驾驶舱";
    if (z < PARTITIONS[0]) return "前登机门";
    if (z > PARTITIONS[1]) return "后厨房";
    const row = Math.round((z - FIRST_ROW) / PITCH) + 1;
    return `客舱第 ${Math.max(1, Math.min(ROWS, row))} 排`;
}
