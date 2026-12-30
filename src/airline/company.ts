/** The company: money, aircraft, airports and the record. Plain data that can be saved. */
import { AIRPORTS } from "../world/layout";
import { AIRPORT_PRICES, PLANE_ORDER, PLANES, RESALE, START_MONEY, type PlaneType } from "./prices";
import type { Settlement } from "./settlement";

export interface OwnedPlane {
    type: PlaneType;
    /** Airport id. */
    at: string;
}

export interface Company {
    version: 1;
    money: number;
    airports: string[];
    planes: OwnedPlane[];
    /** The aircraft chosen for the next flight. */
    active: PlaneType;
    /** Those that arrived. */
    flights: number;
    /** Seconds in the air. */
    flown: number;
    /** Draws the jobs on offer; changes after every flight. */
    seed: number;
}

export const newCompany = (seed: number): Company => ({
    version: 1,
    money: START_MONEY,
    airports: Object.keys(AIRPORT_PRICES).filter((id) => AIRPORT_PRICES[id] === 0),
    planes: [{ type: "c172", at: PLANES.c172.delivery }],
    active: "c172",
    flights: 0,
    flown: 0,
    seed,
});

export const planeOf = (company: Company, type: PlaneType): OwnedPlane | undefined =>
    company.planes.find((plane) => plane.type === type);

export const activePlane = (company: Company): OwnedPlane =>
    planeOf(company, company.active) ?? company.planes[0];

/** All of these return false and change nothing when it is not possible. */
export function buyPlane(company: Company, type: PlaneType): boolean {
    const { price, delivery } = PLANES[type];
    if (planeOf(company, type) || company.money < price) return false;
    company.money -= price;
    company.planes.push({ type, at: delivery });
    company.active = type;
    return true;
}

export const resalePrice = (type: PlaneType) => Math.round(PLANES[type].price * RESALE);

/** The first aircraft stays, so that there is always a way to earn money. */
export function sellPlane(company: Company, type: PlaneType): boolean {
    if (type === "c172" || !planeOf(company, type)) return false;
    company.money += resalePrice(type);
    company.planes = company.planes.filter((plane) => plane.type !== type);
    if (company.active === type) company.active = company.planes[0].type;
    return true;
}

export function openAirport(company: Company, id: string): boolean {
    const price = AIRPORT_PRICES[id];
    if (price === undefined || company.airports.includes(id) || company.money < price) return false;
    company.money -= price;
    company.airports.push(id);
    return true;
}

/** Money never falls below nothing. */
export function spend(company: Company, amount: number): void {
    company.money = Math.max(0, company.money - amount);
}

export function book(company: Company, type: PlaneType, result: Settlement, seconds: number): void {
    spend(company, -result.net);
    const plane = planeOf(company, type);
    if (plane) plane.at = result.at;
    if (!result.good) return;
    company.flights += 1;
    company.flown += Math.round(seconds);
}

export const complete = (company: Company): boolean =>
    company.planes.length === PLANE_ORDER.length && company.airports.length === AIRPORTS.length;

const isRecord = (value: unknown): value is Record<string, unknown> =>
    typeof value === "object" && value !== null;
const isCount = (value: unknown): value is number =>
    typeof value === "number" && Number.isFinite(value) && value >= 0;
const isPlace = (value: unknown): value is string =>
    typeof value === "string" && AIRPORTS.some(({ id }) => id === value);
const isType = (value: unknown): value is PlaneType => PLANE_ORDER.some((type) => type === value);

/** Reads a saved company; null when the text is not one. */
export function parseCompany(text: string): Company | null {
    let data: unknown;
    try {
        data = JSON.parse(text);
    } catch {
        return null;
    }
    if (!isRecord(data) || data.version !== 1) return null;
    const { money, airports, planes, active, flights, flown, seed } = data;
    if (![money, flights, flown, seed].every(isCount) || !isType(active)) return null;
    if (!Array.isArray(airports) || !airports.every(isPlace) || !Array.isArray(planes)) return null;
    const owned: OwnedPlane[] = [];
    for (const plane of planes) {
        if (!isRecord(plane) || !isType(plane.type) || !isPlace(plane.at)) return null;
        if (owned.some(({ type }) => type === plane.type)) return null;
        owned.push({ type: plane.type, at: plane.at });
    }
    if (!owned.some(({ type }) => type === "c172")) return null;
    const start = newCompany(seed as number);
    return {
        ...start,
        money: money as number,
        flights: flights as number,
        flown: flown as number,
        airports: [...new Set([...start.airports, ...airports])],
        planes: owned,
        active: owned.some(({ type }) => type === active) ? active : "c172",
    };
}
