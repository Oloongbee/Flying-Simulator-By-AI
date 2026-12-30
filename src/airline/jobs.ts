/** The jobs on offer at an airport: destination, passengers, weather and pay. */
import { AIRCRAFT_SPECS } from "../core/aircraft-specs";
import { CLEAR_SKY } from "../core/sky";
import type {
    Airport,
    SkyConditions,
    TerrainSampler,
    TimeOfDay,
    WeatherSettings,
} from "../core/types";
import { seededRandom } from "../game/random";
import { departureRunway } from "../game/runway";
import { landingRunways, secondsToFly } from "../route/estimate";
import { landingRefusal } from "../route/suitability";
import { AIRPORTS } from "../world/layout";
import { fullFare, PLANES, type PlaneType } from "./prices";

export type JobKind = "normal" | "night" | "weather" | "express" | "vip" | "ferry";

export const JOB_KINDS: Record<JobKind, { name: string; pay: number; note: string }> = {
    normal: { name: "普通", pay: 1, note: "" },
    night: { name: "夜航", pay: 1.15, note: "夜里飞" },
    weather: { name: "坏天气", pay: 1.3, note: "" },
    express: { name: "加急", pay: 1.4, note: "计划时间很紧" },
    vip: { name: "贵宾", pay: 1.5, note: "落地没到“良好”只付一半" },
    ferry: { name: "空飞", pay: 0, note: "没有乘客，只付油费和起降费" },
};

export interface Job {
    kind: JobKind;
    plane: PlaneType;
    from: string;
    to: string;
    passengers: number;
    /** The fare before anything is added or taken off. */
    pay: number;
    /** An average fare, which the landing fee of an empty flight is charged on. */
    worth: number;
    /** Seconds from releasing the brakes to standing still. */
    planned: number;
    timeOfDay: TimeOfDay;
    weather: WeatherSettings;
    sky: SkyConditions;
    seed: number;
}

const OFFERS = 4;
const FOOT = 0.3048;

export const airportById = (id: string): Airport => AIRPORTS.find((each) => each.id === id)!;

/** Open airports this aircraft can fly to from where it is. */
export function destinations(plane: PlaneType, from: string, open: readonly string[]): Airport[] {
    return AIRPORTS.filter(
        ({ id }) =>
            id !== from &&
            open.includes(id) &&
            !landingRefusal(AIRCRAFT_SPECS[plane], airportById(id))
    );
}

interface Place {
    plane: PlaneType;
    from: string;
    terrain: Pick<TerrainSampler, "heightAt">;
}

/** Kinds of the four jobs: always a plain one, never the same special one twice. */
function drawKinds(random: () => number): JobKind[] {
    const special: JobKind[] = ["night", "weather", "express", "vip"];
    const kinds: JobKind[] = ["normal"];
    while (kinds.length < OFFERS) {
        if (random() < 0.3) kinds.push("normal");
        else kinds.push(special.splice(Math.floor(random() * special.length), 1)[0]);
    }
    return kinds;
}

function calmWeather(random: () => number, sheltered: boolean): WeatherSettings {
    const windSpeed = Math.round(1 + random() * (sheltered ? 3 : 7));
    return {
        windDirection: Math.round(random() * 35) * 10,
        windSpeed,
        gustSpeed: windSpeed + 2,
        turbulence: 0.08 + random() * 0.12,
    };
}

/** Low cloud for aircraft that find the runway by themselves, otherwise a gusty crosswind. */
function badWeather(random: () => number, plane: PlaneType, airport: Airport, oneWay: boolean) {
    const rain = 0.4 + random() * 0.4;
    if (AIRCRAFT_SPECS[plane].autoflight && !oneWay && random() < 0.5) {
        const ceiling = airport.elevation + Math.round(350 + random() * 350) * FOOT;
        const weather = { ...calmWeather(random, false), turbulence: 0.1 };
        return { weather, sky: { visibility: 3500, ceiling, rain } };
    }
    const light = plane === "c172" || oneWay;
    const windSpeed = Math.round((light ? 9 : 14) + random() * (light ? 3 : 5));
    const side = random() < 0.5 ? -1 : 1;
    // A valley that can only be used in one direction has to have the wind right across.
    const angle = oneWay ? 85 : 40 + random() * 30;
    const { heading } = airport.ends[airport.landingEnd ?? (random() < 0.5 ? 0 : 1)];
    const windDirection = Math.round((heading + side * angle + 360) % 360);
    const weather = { windDirection, windSpeed, gustSpeed: windSpeed + 5, turbulence: 0.3 };
    return { weather, sky: { visibility: 12000, ceiling: null, rain } };
}

const DRAWS = 12;
const known = new WeakMap<Place["terrain"], Map<string, number | null>>();

/** Planning takes a while, so every pair of runways is worked out once. */
function secondsBetween({ plane, from, terrain }: Place, to: Airport, weather: WeatherSettings) {
    const departure = departureRunway(airportById(from), weather);
    const options = landingRunways(to, weather);
    const ends = [departure, ...options].map(({ end }) => end.designator).join(" ");
    const key = `${plane} ${from} ${to.id} ${ends}`;
    let times = known.get(terrain);
    if (!times) known.set(terrain, (times = new Map()));
    let seconds = times.get(key);
    if (seconds === undefined) {
        seconds = secondsToFly(AIRCRAFT_SPECS[plane], terrain, departure, options);
        times.set(key, seconds);
    }
    return seconds;
}

/** Weather in which the mountains leave a safe way from one runway to the other. */
function drawWeather(random: () => number, place: Place, to: Airport, bad: boolean) {
    const from = airportById(place.from);
    const oneWay = from.landingEnd !== undefined || to.landingEnd !== undefined;
    for (let draw = 0; draw < DRAWS; draw++) {
        const { weather, sky } = bad
            ? badWeather(random, place.plane, to, oneWay)
            : { weather: calmWeather(random, oneWay), sky: { ...CLEAR_SKY } };
        const seconds = secondsBetween(place, to, weather);
        if (seconds !== null) return { weather, sky, seconds };
    }
    return null;
}

/** One job, or null when there is no safe way to the destination. */
function makeJob(kind: JobKind, place: Place, to: Airport, seed: number): Job | null {
    const random = seededRandom(seed);
    const { plane, from } = place;
    const drawn = drawWeather(random, place, to, kind === "weather");
    if (!drawn) return null;
    const { seconds, weather, sky } = drawn;
    const usual = seconds * 1.1 + 120;
    const planned = kind === "express" ? seconds + 60 : usual;
    const full = fullFare(plane, usual);
    const { seats } = PLANES[plane];
    const { pay } = JOB_KINDS[kind];
    const passengers = pay ? Math.round(seats * (0.75 + random() * 0.25)) : 0;
    const day: TimeOfDay[] = ["dawn", "noon", "noon", "dusk"];
    return {
        kind,
        plane,
        from,
        to: to.id,
        passengers,
        pay: Math.round((full * passengers * pay) / seats),
        worth: Math.round(full * 0.875),
        planned: Math.round(planned / 30) * 30,
        timeOfDay: kind === "night" ? "night" : day[Math.floor(random() * day.length)],
        weather,
        sky,
        seed,
    };
}

export function drawJobs(place: Place, open: readonly string[], seed: number): Job[] {
    const random = seededRandom(seed);
    const places = destinations(place.plane, place.from, open);
    if (places.length === 0) return [];
    const first = Math.floor(random() * places.length);
    return drawKinds(random).flatMap((kind, index) => {
        // Every destination comes up before one is repeated.
        const to = places[(first + index) % places.length];
        return makeJob(kind, place, to, Math.floor(random() * 2 ** 31)) ?? [];
    });
}

export const ferryJob = (place: Place, to: string, seed: number): Job | null =>
    makeJob("ferry", place, airportById(to), seed);
