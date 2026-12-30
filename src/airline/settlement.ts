/** What a finished flight brings in and costs. */
import { AIRCRAFT_SPECS } from "../core/aircraft-specs";
import type { LandingReport } from "../game/scoring";
import { airportById, JOB_KINDS, type Job } from "./jobs";
import {
    CANCELLATION,
    CRASH,
    fuelCost,
    fuelKilograms,
    LANDING_FEE,
    moneyText,
    PLANES,
    REPAIR,
} from "./prices";

export type Outcome =
    | {
          kind: "landed";
          /** Airport the aircraft stands at. */
          at: string;
          seconds: number;
          gallons: number;
          grade: LandingReport["grade"];
          sinkRate: number;
          /** The autopilot flew the last hundred feet. */
          automatic: boolean;
          realistic: boolean;
      }
    | { kind: "crashed"; reason: string }
    /** Given up, or standing somewhere in the fields. */
    | { kind: "cancelled"; stranded?: boolean };

export interface Settlement {
    title: string;
    good: boolean;
    rows: [label: string, amount: string][];
    net: number;
    /** Where the aircraft is afterwards. */
    at: string;
    note: string;
}

const PUNCTUAL = 0.1;
const HAND_FLOWN: Record<LandingReport["grade"], number> = {
    优秀: 0.2,
    良好: 0.1,
    合格: 0,
    需要练习: -0.25,
};

/** Share of the fare for the arrival time: a bonus, nothing, or a growing deduction. */
export function punctuality(late: number, express: boolean): number {
    if (late <= 0) return PUNCTUAL;
    const minutes = late / 60 - (express ? 1 : 3);
    return minutes <= 0 ? 0 : -Math.min(0.3, Math.ceil(minutes) * 0.05);
}

function lateText(late: number): string {
    const minutes = Math.floor(Math.abs(late) / 60);
    const seconds = Math.round(Math.abs(late) % 60);
    const text = minutes ? `${minutes} 分 ${seconds} 秒` : `${seconds} 秒`;
    return late <= 0 ? `早到 ${text}` : `晚到 ${text}`;
}

function landed(job: Job, flight: Extract<Outcome, { kind: "landed" }>): Settlement {
    const rows: Settlement["rows"] = [];
    let net = 0;
    const book = (label: string, amount: number) => {
        const rounded = Math.round(amount);
        const text = `${rounded > 0 ? "+" : ""}${moneyText(rounded)}`;
        rows.push([label, rounded === 0 ? "不加不减" : text]);
        net += rounded;
    };
    const arrived = flight.at === job.to;
    const paid = arrived && job.pay > 0;
    let note = "";
    if (paid) {
        const pleased = flight.grade === "优秀" || flight.grade === "良好";
        const halved = job.kind === "vip" && !pleased;
        const pay = halved ? job.pay / 2 : job.pay;
        const { name } = JOB_KINDS[job.kind];
        book(`${name}单，${job.passengers} 位乘客${halved ? "，贵宾不满意，付一半" : ""}`, pay);
        const late = flight.seconds - job.planned;
        book(lateText(late), pay * punctuality(late, job.kind === "express"));
        const share = HAND_FLOWN[flight.grade];
        const way = flight.automatic ? "自动落地" : "手动落地";
        book(`${way}${flight.grade}`, pay * (flight.automatic ? Math.min(0, share) : share));
        if (flight.realistic) book("真实难度", pay * 0.1);
        if (flight.automatic && share > 0) note = "自己手动落地，落得好还能多拿一到两成。";
    }
    const kilograms = Math.round(fuelKilograms(job.plane, flight.gallons));
    book(`油费，${kilograms} 公斤`, -fuelCost(job.plane, flight.gallons));
    book("起降费", -(job.pay || job.worth) * LANDING_FEE);
    const hard = flight.sinkRate > AIRCRAFT_SPECS[job.plane].touchdown.hard;
    if (hard) book("接地太重，检修起落架", -PLANES[job.plane].value * REPAIR);
    const { name } = airportById(flight.at);
    if (!arrived) note = `没有送到${airportById(job.to).name}，拿不到报酬。`;
    const title = arrived ? `到达${name}` : `降落在${name}`;
    return { title, good: arrived, rows, net, at: flight.at, note };
}

export const cancellationCost = (job: Job) => Math.round(job.pay * CANCELLATION);

export function settle(job: Job, outcome: Outcome): Settlement {
    if (outcome.kind === "landed") return landed(job, outcome);
    const from = airportById(job.from).name;
    const crashed = outcome.kind === "crashed";
    const cost = crashed ? Math.round(PLANES[job.plane].value * CRASH) : cancellationCost(job);
    const label = crashed ? "修理飞机" : "退票赔偿";
    const stranded = outcome.kind === "cancelled" && outcome.stranded;
    return {
        title: crashed ? "坠毁" : stranded ? "停在了机场外面" : "放弃了这一班",
        good: false,
        rows: cost ? [[label, moneyText(-cost)]] : [],
        net: -cost,
        at: job.from,
        note: `${crashed ? outcome.reason : ""}飞机送回${from}。`,
    };
}
