import { describe, expect, it } from "vitest";
import { AIRCRAFT_SPECS } from "../core/aircraft-specs";
import { seededRandom } from "../game/random";
import { landingRefusal } from "../route/suitability";
import { AIRPORTS } from "../world/layout";
import { createTerrainData } from "../world/terrain-data";
import {
    activePlane,
    book,
    buyPlane,
    complete,
    newCompany,
    openAirport,
    parseCompany,
    sellPlane,
    spend,
} from "./company";
import { airportById, destinations, drawJobs, ferryJob, type Job } from "./jobs";
import { AIRPORT_PRICES, moneyText, PLANE_ORDER, PLANES, type PlaneType } from "./prices";
import { punctuality, settle, type Outcome } from "./settlement";

const terrain = createTerrainData();
const everywhere = Object.keys(AIRPORT_PRICES);
const jobsFrom = (plane: PlaneType, from: string, seed: number, open = everywhere) =>
    drawJobs({ plane, from, terrain }, open, seed);

type Flown = Partial<Extract<Outcome, { kind: "landed" }>>;

const landed = (job: Job, change: Flown = {}): Outcome => ({
    kind: "landed",
    at: job.to,
    seconds: job.planned - 10,
    gallons: 15,
    grade: "优秀",
    sinkRate: 150,
    automatic: false,
    realistic: false,
    ...change,
});

describe("jobs", () => {
    it.each(PLANE_ORDER)("offers the %s four flights from every airport it can use", (plane) => {
        const spec = AIRCRAFT_SPECS[plane];
        for (const { id } of AIRPORTS.filter((airport) => !landingRefusal(spec, airport))) {
            for (let seed = 1; seed <= 3; seed++) {
                const jobs = jobsFrom(plane, id, seed);
                expect(jobs).toHaveLength(4);
                for (const job of jobs) {
                    expect(job.to).not.toBe(id);
                    expect(landingRefusal(spec, airportById(job.to))).toBeNull();
                    expect(job.passengers).toBeLessThanOrEqual(PLANES[plane].seats);
                    expect(job.planned).toBeGreaterThan(240);
                    expect(job.planned).toBeLessThan(2100);
                    expect(job.pay).toBeGreaterThan(0);
                }
            }
        }
    });

    it("always has a plain job and never the same special one twice", () => {
        for (let seed = 1; seed < 40; seed++) {
            const kinds = jobsFrom("a320", "harbor", seed).map(({ kind }) => kind);
            const special = kinds.filter((kind) => kind !== "normal");
            expect(kinds).toContain("normal");
            expect(new Set(special).size).toBe(special.length);
        }
    });

    it("only flies to open airports", () => {
        const { airports } = newCompany(1);
        const names = jobsFrom("c172", "home", 5, airports).map(({ to }) => to);
        expect(new Set(names)).toEqual(new Set(["valley", "harbor"]));
        expect(destinations("a320", "harbor", airports)).toEqual([]);
        expect(jobsFrom("a320", "harbor", 5, airports)).toEqual([]);
    });

    it("stays the same for the same seed and leaves no margin on express flights", () => {
        expect(jobsFrom("c172", "home", 9)).toEqual(jobsFrom("c172", "home", 9));
        const jobs = Array.from({ length: 60 }, (_, seed) => jobsFrom("b747", "west", seed)).flat();
        const mean = (kind: string) => {
            const times = jobs.filter((job) => job.kind === kind).map(({ planned }) => planned);
            return times.reduce((sum, time) => sum + time) / times.length;
        };
        expect(mean("express")).toBeLessThan(mean("normal") - 60);
    });

    it("keeps the wind in the valley across the runway", () => {
        for (let seed = 1; seed < 60; seed++) {
            for (const job of jobsFrom("c172", "home", seed)) {
                if (job.to !== "valley") continue;
                const angle = ((job.weather.windDirection - 340) * Math.PI) / 180;
                expect(-Math.cos(angle) * job.weather.windSpeed).toBeLessThan(5);
                expect(job.weather.windSpeed).toBeLessThanOrEqual(12);
            }
        }
    });
});

describe("settling a flight", () => {
    const [job] = jobsFrom("kingair350", "home", 3).filter(({ kind }) => kind === "normal");

    it("pays more for good landings by hand", () => {
        const hand = settle(job, landed(job)).net;
        const automatic = settle(job, landed(job, { automatic: true })).net;
        const poor = settle(job, landed(job, { grade: "需要练习" })).net;
        expect(hand - automatic).toBeCloseTo(job.pay * 0.2, -1);
        expect(automatic - poor).toBeCloseTo(job.pay * 0.25, -1);
        expect(settle(job, landed(job, { realistic: true })).net).toBeGreaterThan(hand);
    });

    it("adds up to what the rows say", () => {
        const { rows, net } = settle(job, landed(job, { sinkRate: 700, grade: "需要练习" }));
        expect(rows.map(([label]) => label)).toContain("接地太重，检修起落架");
        expect(rows.length).toBe(6);
        expect(net).toBeGreaterThan(0);
    });

    it("takes off for being late", () => {
        expect(punctuality(-5, false)).toBe(0.1);
        expect(punctuality(170, false)).toBe(0);
        expect(punctuality(170, true)).toBe(-0.1);
        expect(punctuality(200, false)).toBe(-0.05);
        expect(punctuality(3000, false)).toBe(-0.3);
    });

    it("pays half when an important passenger is not pleased", () => {
        const vip: Job = { ...job, kind: "vip" };
        const pleased = settle(vip, landed(vip, { grade: "良好", automatic: true })).net;
        const annoyed = settle(vip, landed(vip, { grade: "合格", automatic: true })).net;
        expect(pleased - annoyed).toBeCloseTo(job.pay * 0.55, -1);
    });

    it("pays nothing at another airport, and only costs money when empty", () => {
        const elsewhere = settle(job, landed(job, { at: "harbor" }));
        expect(elsewhere.net).toBeLessThan(0);
        expect(elsewhere.at).toBe("harbor");
        const ferry = ferryJob({ plane: "kingair350", from: "home", terrain }, "valley", 1)!;
        expect(settle(ferry, landed(ferry)).net).toBeLessThan(0);
    });

    it("sends the aircraft back after a crash or a cancellation", () => {
        const crash = settle(job, { kind: "crashed", reason: "撞上了地面。" });
        expect(crash).toMatchObject({ net: -15000, at: "home", good: false });
        const cancelled = settle(job, { kind: "cancelled" });
        expect(cancelled.net).toBe(-Math.round(job.pay * 0.1));
        expect(cancelled.at).toBe("home");
    });
});

describe("the company", () => {
    it("buys, sells and opens only what it can pay for", () => {
        const company = newCompany(1);
        expect(buyPlane(company, "kingair350")).toBe(false);
        expect(sellPlane(company, "c172")).toBe(false);
        company.money = 250000;
        expect(buyPlane(company, "kingair350")).toBe(true);
        expect(buyPlane(company, "kingair350")).toBe(false);
        expect(company).toMatchObject({ money: 100000, active: "kingair350" });
        expect(openAirport(company, "north")).toBe(true);
        expect(openAirport(company, "north")).toBe(false);
        expect(openAirport(company, "west")).toBe(false);
        expect(sellPlane(company, "kingair350")).toBe(true);
        expect(company).toMatchObject({ money: 145000, active: "c172" });
    });

    it("never owes money", () => {
        const company = newCompany(1);
        spend(company, 999999);
        expect(company.money).toBe(0);
        expect(jobsFrom("c172", "home", 1, company.airports).length).toBe(4);
    });

    it("survives saving and refuses anything else", () => {
        const company = newCompany(7);
        company.money = 200000;
        buyPlane(company, "kingair350");
        expect(parseCompany(JSON.stringify(company))).toEqual(company);
        const wrong = [
            "",
            "[]",
            "{}",
            JSON.stringify({ ...company, money: -1 }),
            JSON.stringify({ ...company, planes: [] }),
            JSON.stringify({ ...company, planes: [{ type: "c172", at: "nowhere" }] }),
            JSON.stringify({ ...company, version: 2 }),
        ];
        for (const text of wrong) expect(parseCompany(text)).toBeNull();
    });

    it("writes amounts briefly", () => {
        const amounts = [0, 480, -9999, 20000, -118079, 409928, 16000000];
        expect(amounts.map(moneyText)).toEqual([
            "0 元",
            "480 元",
            "−9999 元",
            "2 万元",
            "−11.8 万元",
            "41 万元",
            "1600 万元",
        ]);
    });
});

/** Gallons a minute, measured on automatic flights. */
const THIRST: Record<PlaneType, number> = {
    c172: 0.16,
    kingair350: 2.2,
    a320: 14.5,
    b747: 65,
    a380: 95,
};

/** Flights until everything has been bought, always taking the best paid job per minute. */
function playThrough(seed: number, flight: (job: Job) => Flown): number {
    const company = newCompany(seed);
    while (!complete(company) && company.flights < 200) {
        const next = PLANE_ORDER.find((type) => !company.planes.some((own) => own.type === type));
        const needed = next !== "kingair350" ? ["north", "west", "east"] : [];
        const closed = needed.find((id) => !company.airports.includes(id));
        if (closed ? openAirport(company, closed) : next && buyPlane(company, next)) continue;
        const { type, at } = activePlane(company);
        const jobs = jobsFrom(type, at, company.seed + company.flights, company.airports);
        const [job] = jobs.sort((a, b) => b.pay / b.planned - a.pay / a.planned);
        const gallons = (THIRST[type] * job.planned) / 60;
        const outcome = landed(job, { gallons, automatic: type !== "c172", ...flight(job) });
        book(company, type, settle(job, outcome), job.planned);
    }
    return company.flights;
}

describe("the pace of the game", () => {
    const average = (flight: (job: Job) => Flown) => {
        const counts = Array.from({ length: 12 }, (_, seed) => playThrough(seed * 1000, flight));
        return counts.reduce((sum, count) => sum + count) / counts.length;
    };

    it("needs a few dozen flights to own everything", () => {
        const automatic = average(({ plane }) => ({ grade: plane === "c172" ? "合格" : "优秀" }));
        expect(automatic).toBeGreaterThan(24);
        expect(automatic).toBeLessThan(45);
        const byHand = average(() => ({ automatic: false }));
        expect(byHand).toBeLessThan(automatic);
    });

    it("can be finished by a clumsy pilot, too", () => {
        const random = seededRandom(4);
        const clumsy = average(() => ({ grade: "需要练习", sinkRate: random() < 0.3 ? 900 : 300 }));
        expect(clumsy).toBeLessThan(75);
    });
});
