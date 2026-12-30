/** Floor plan of a cabin with one or two decks. Body frame: metres, +x right, +y up, +z aft. */
import type { FloorPoint, PassengerSeat, WalkArea } from "../../core/types";
import { stationAt } from "../airliner/body";
import type { BodyStation } from "../airliner/types";

/** One seat block across; one letter per seat from left to right. */
export interface SeatColumn {
    x: number;
    letters: string;
}

export interface Section {
    /** Station of the first row and its number. */
    first: number;
    startRow: number;
    rows: number;
    pitch: number;
    columns: SeatColumn[];
}

export type Face = "left" | "right" | "front" | "aft";

/** Floor to ceiling cabinet. */
export interface Unit {
    kind: "galley" | "lavatory" | "plain";
    left: number;
    right: number;
    front: number;
    aft: number;
    /** The side with the doors. */
    face: Face;
}

export interface Bins {
    /** Aisle edge and outer edge of the side bins; height of the lower edge above the floor. */
    inner: number;
    outer: number;
    base: number;
    sides: [number, number][];
    /** Stretches with bins over the middle seats. */
    centre: [number, number][];
}

export interface Stairs {
    low: { z: number; floor: number };
    high: { z: number; floor: number };
    /** A full flight has side walls below and a balustrade above; steps in a corridor do not. */
    enclosed: boolean;
}

export interface DeckPlan {
    name: string;
    floor: number;
    /** Ceiling heights (body frame) up to each station, front to back. */
    ceilings: { until: number; height: number }[];
    front: number;
    aft: number;
    /** End walls the deck needs; the flight deck brings its own. */
    walls: { front: boolean; aft: boolean };
    /** Window centre above the floor, and the stations painted outside. */
    windowHeight: number;
    windows: { first: number; pitch: number };
    doors: number[];
    sections: Section[];
    units: Unit[];
    /** Panels from this distance off the centre line to the wall, on both sides. */
    partitions: { z: number; inner: number }[];
    bins: Bins;
    /** Vinyl instead of carpet. */
    vinyl: [number, number][];
    /** Names of the places between the seat sections. */
    zones: { front: number; aft: number; name: string }[];
}

export interface CabinColours {
    seat: number;
    headrest: number;
    carpet: number;
}

export interface CabinPlan {
    fuselage: BodyStation[];
    /** Rear wall of the flight deck and height of its floor. */
    cockpit: { aft: number; floor: number };
    decks: DeckPlan[];
    stairs: Stairs[];
    areas: WalkArea[];
    /** Where the captain stands behind the pilots' seats. */
    seat: FloorPoint;
    colours: CabinColours;
    /** Station of the engines, on average. */
    engines: number;
}

export const SEAT_WIDTH = 0.47;
/** Half width of the stair flight, and of the opening above it. */
export const STAIR_HALF = 0.5;
const LINING = 0.09;

/** A deck together with the shape of the fuselage around it. */
export class DeckShape {
    constructor(
        readonly plan: DeckPlan,
        private readonly fuselage: BodyStation[],
        readonly stairs: Stairs[]
    ) {}

    /** Distance from the centre line to the wall lining. */
    wall(z: number, y: number): number {
        const [, half, top, bottom, widest] = stationAt(this.fuselage, z);
        const part = y > widest ? (y - widest) / (top - widest) : (widest - y) / (widest - bottom);
        return half * Math.sqrt(Math.max(0, 1 - part * part)) - LINING;
    }

    ceiling(z: number): number {
        const { ceilings } = this.plan;
        return (ceilings.find(({ until }) => z < until) ?? ceilings[ceilings.length - 1]).height;
    }

    /** Stair openings in the floor (this deck is the upper one) or in the ceiling. */
    openings(surface: "floor" | "ceiling"): [number, number][] {
        return this.stairs
            .filter(({ enclosed, low, high }) => {
                const floor = surface === "floor" ? high.floor : low.floor;
                return enclosed && floor === this.plan.floor;
            })
            .map(({ low, high }) => stairSpan(low.z, high.z));
    }

    get windowStations(): number[] {
        const { windows, doors, front, aft } = this.plan;
        const stations: number[] = [];
        for (let z = windows.first; z < aft - 0.3; z += windows.pitch) {
            const door = doors.some((station) => Math.abs(station - z) < 0.72);
            if (z > front + 0.3 && !door) stations.push(z);
        }
        return stations;
    }
}

/** Stretch of the stairwell, with a little head room beyond the lowest step. */
function stairSpan(low: number, high: number): [number, number] {
    return low < high ? [low - 0.2, high] : [high, low + 0.2];
}

/** Repeatable 0 … 1 per seat, so the same people sit there every time. */
export function chance(seat: number, salt: number): number {
    const value = Math.sin(seat * 127.1 + salt * 311.7) * 43758.5453;
    return value - Math.floor(value);
}

export interface SeatPlace extends PassengerSeat {
    /** Number for the random choices. */
    index: number;
    taken: boolean;
}

export function seatPlaces(deck: DeckPlan, section: Section): SeatPlace[] {
    const places: SeatPlace[] = [];
    for (let i = 0; i < section.rows; i++) {
        const row = section.startRow + i;
        for (const { x, letters } of section.columns) {
            [...letters].forEach((letter, k) => {
                const offset = (k - (letters.length - 1) / 2) * SEAT_WIDTH;
                const index = row * 26 + letter.charCodeAt(0) + deck.floor * 1000;
                places.push({
                    x: x + offset,
                    y: deck.floor,
                    z: section.first + i * section.pitch,
                    label: `${row}${letter}`,
                    index,
                    taken: chance(index, 1) < 0.68,
                });
            });
        }
    }
    return places;
}

export interface Obstacle {
    left: number;
    right: number;
    front: number;
    aft: number;
}

/** Everything on a deck nobody can walk through, apart from the skin. */
export function obstacles(plan: CabinPlan, deck: DeckPlan): Obstacle[] {
    const found: Obstacle[] = deck.units.map(({ left, right, front, aft }) => ({
        left,
        right,
        front,
        aft,
    }));
    for (const { first, rows, pitch, columns } of deck.sections) {
        for (const { x, letters } of columns) {
            const half = (letters.length * SEAT_WIDTH) / 2;
            const aft = first + (rows - 1) * pitch + 0.36;
            found.push({ left: x - half, right: x + half, front: first - 0.23, aft });
        }
    }
    for (const { z, inner } of deck.partitions) {
        found.push({ left: inner, right: 4, front: z, aft: z });
        found.push({ left: -4, right: -inner, front: z, aft: z });
    }
    for (const { low, high, enclosed } of plan.stairs) {
        if (!enclosed || (low.floor !== deck.floor && high.floor !== deck.floor)) continue;
        for (const side of [-1, 1]) {
            const x = side * STAIR_HALF;
            const [front, aft] = [Math.min(low.z, high.z), Math.max(low.z, high.z)];
            found.push({ left: x, right: x, front, aft });
        }
    }
    return found;
}

export function placeName(plan: CabinPlan, point: FloorPoint): string {
    if (point.z < plan.cockpit.aft) return "驾驶舱";
    const deck = [...plan.decks].sort(
        (a, b) => Math.abs(a.floor - point.y) - Math.abs(b.floor - point.y)
    )[0];
    if (Math.abs(deck.floor - point.y) > 0.2) {
        return Math.abs(plan.cockpit.floor - point.y) < 0.01 ? "驾驶舱门口" : "楼梯";
    }
    const zone = deck.zones.find(({ front, aft }) => point.z >= front && point.z < aft);
    if (zone) return deck.name + zone.name;
    let nearest = { distance: Infinity, row: 1 };
    for (const { first, rows, pitch, startRow } of deck.sections) {
        const i = Math.max(0, Math.min(rows - 1, Math.round((point.z - first) / pitch)));
        const distance = Math.abs(first + i * pitch - point.z);
        if (distance < nearest.distance) nearest = { distance, row: startRow + i };
    }
    return `${deck.name}第 ${nearest.row} 排`;
}

/** Aisle strip: the body is about 0.4 m wide, the aisles a little over 0.5 m. */
export const aisle = (x: number, front: number, aft: number, floor: number): WalkArea => ({
    left: x - 0.1,
    right: x + 0.1,
    front,
    aft,
    floor,
});

/** Open floor across the cabin. */
export const across = (half: number, front: number, aft: number, floor: number): WalkArea => ({
    left: -half,
    right: half,
    front,
    aft,
    floor,
});

export function stairArea({ low, high, enclosed }: Stairs): WalkArea {
    const half = enclosed ? 0.26 : 0.18;
    const [front, aft] = low.z < high.z ? [low, high] : [high, low];
    return {
        left: -half,
        right: half,
        front: front.z,
        aft: aft.z,
        floor: front.floor,
        aftFloor: aft.floor,
    };
}
