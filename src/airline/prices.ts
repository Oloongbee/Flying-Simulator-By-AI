/** Prices, seats and fares of the airline game. The money only exists in the game. */
import type { AircraftId } from "../core/types";

export interface PlaneOffer {
    price: number;
    /** What a write-off or a hard landing is charged on; the first aircraft came for free. */
    value: number;
    seats: number;
    /** Per seat: a fixed part and one for every planned minute. */
    ticket: number;
    perMinute: number;
    /** Airport where a new aircraft is handed over. */
    delivery: string;
}

export const PLANES = {
    c172: {
        price: 0,
        value: 60000,
        seats: 3,
        ticket: 1500,
        perMinute: 350,
        delivery: "home",
    },
    kingair350: {
        price: 150000,
        value: 150000,
        seats: 9,
        ticket: 3000,
        perMinute: 900,
        delivery: "home",
    },
    a320: {
        price: 900000,
        value: 900000,
        seats: 162,
        ticket: 800,
        perMinute: 140,
        delivery: "harbor",
    },
    b747: {
        price: 4500000,
        value: 4500000,
        seats: 472,
        ticket: 1100,
        perMinute: 200,
        delivery: "harbor",
    },
    a380: {
        price: 16000000,
        value: 16000000,
        seats: 730,
        ticket: 1300,
        perMinute: 240,
        delivery: "harbor",
    },
} satisfies Partial<Record<AircraftId, PlaneOffer>>;

export type PlaneType = keyof typeof PLANES;
export const PLANE_ORDER: PlaneType[] = ["c172", "kingair350", "a320", "b747", "a380"];

/** What opening an airport costs; those for 0 are open from the start. */
export const AIRPORT_PRICES: Record<string, number> = {
    home: 0,
    valley: 0,
    harbor: 0,
    north: 60000,
    west: 150000,
    east: 150000,
};

export const START_MONEY = 20000;
export const RESALE = 0.7;

/** Yuan per kilogram, far above reality: otherwise the fuel would hardly matter. */
const FUEL_PRICE = 60;
export const LANDING_FEE = 0.05;
export const REPAIR = 0.01;
export const CRASH = 0.1;
export const CANCELLATION = 0.1;

const kilogramsPerGallon = (type: PlaneType) => (type === "c172" ? 2.72 : 3.04);
export const fuelKilograms = (type: PlaneType, gallons: number) =>
    gallons * kilogramsPerGallon(type);
export const fuelCost = (type: PlaneType, gallons: number) =>
    fuelKilograms(type, gallons) * FUEL_PRICE;

/** The fare of all seats together for a planned time in seconds. */
export function fullFare(type: PlaneType, planned: number): number {
    const { seats, ticket, perMinute } = PLANES[type];
    return seats * (ticket + (perMinute * planned) / 60);
}

export function moneyText(amount: number): string {
    const sign = amount < 0 ? "−" : "";
    const size = Math.abs(Math.round(amount));
    if (size < 10000) return `${sign}${size} 元`;
    const digits = size < 1000000 ? 1 : 0;
    return `${sign}${Number((size / 10000).toFixed(digits))} 万元`;
}
