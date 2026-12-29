/** Landing assessment: collects touchdowns and turns them into a score card. */
import { AIRCRAFT_SPECS } from "../core/aircraft-specs";
import type { AircraftSpec, TouchdownEvent } from "../core/types";
import { isLight } from "./aircraft-profile";
import { headingDifference, runwayCoordinates, type RunwayTarget } from "./runway";

export interface LandingReport {
    runwayName: string;
    sinkRate: number;
    speed: number;
    centrelineOffset: number;
    distancePastThreshold: number;
    bounces: number;
    crabAngle: number;
    onRunway: boolean;
    score: number;
    grade: "优秀" | "良好" | "合格" | "需要练习";
    advice: string;
}

type LandingData = Omit<LandingReport, "score" | "grade" | "advice"> & { runwayWidth?: number };

function lightPenalties(data: LandingData) {
    return [
        {
            points: Math.max(0, data.sinkRate - 150) / 8,
            advice: "接地太重：离地约 5 米时收油门，缓缓带杆，让飞机自己落下去。",
        },
        {
            points: Math.max(0, data.speed - 62) * 1.5,
            advice: "接地速度偏快：五边保持 65 节，拉平后多等一会儿再接地。",
        },
        {
            points: Math.max(0, 40 - data.speed) * 1.5,
            advice: "速度过低：拉平不要太高，接地前保持一点能量。",
        },
        {
            points: Math.max(0, Math.abs(data.centrelineOffset) - 2) * 3,
            advice: "偏离中线：五边早一点修正，用小坡度对准跑道。",
        },
        {
            points: Math.max(0, Math.abs(data.distancePastThreshold - 250) - 150) / 10,
            advice: "接地点偏差大：瞄准跑道上的瞄准点，用油门控制下滑道。",
        },
        {
            points: data.bounces * 15,
            advice: "出现弹跳：接地后保持带杆姿态，不要推杆；弹得高就加油门复飞。",
        },
        {
            points: Math.max(0, Math.abs(data.crabAngle) - 3) * 3,
            advice: "带偏流角接地：拉平时蹬舵把机头对正跑道，同时向上风侧压杆。",
        },
    ];
}

/** Same categories with the speeds, sink rates and aiming point of larger aircraft. */
function transportPenalties(spec: AircraftSpec, data: LandingData) {
    const reference = spec.speeds.final;
    const { good } = spec.touchdown;
    const offset = Math.abs(data.centrelineOffset);
    return [
        {
            points: Math.max(0, data.sinkRate - good * 0.8) / 8,
            advice: `接地太重：离地约 ${spec.heights.flare} 英尺开始带杆，同时收油门。`,
        },
        {
            points: Math.max(0, data.speed - reference - 5) * 1.5,
            advice: `接地速度偏快：五边保持 ${reference} 节，拉平时油门收到慢车。`,
        },
        {
            points: Math.max(0, reference - 18 - data.speed) * 1.5,
            advice: "速度过低：拉平不要太早太高，油门晚一点收。",
        },
        {
            points: Math.max(0, offset - (data.runwayWidth ?? 45) / 15) * 2,
            advice: "偏离中线：五边早一点修正，用小坡度对准跑道。",
        },
        {
            points: Math.max(0, Math.abs(data.distancePastThreshold - 400) - 250) / 15,
            advice: "接地点偏差大：沿下滑道飞向瞄准点，不要平飘。",
        },
        {
            points: data.bounces * 15,
            advice: "出现弹跳：保持接地姿态，不要推杆，也不要再拉。",
        },
        {
            points: Math.max(0, Math.abs(data.crabAngle) - 4) * 3,
            advice: "带偏流角接地：拉平时蹬舵把机头对正跑道。",
        },
    ];
}

/** No engine: speeds of the glider and the sink rate the undercarriage likes. */
function gliderPenalties(data: LandingData) {
    return [
        {
            points: Math.max(0, data.sinkRate - 160) / 8,
            advice: "接地太重：离地约 5 米开始轻轻带杆拉平。",
        },
        {
            points: Math.max(0, data.speed - 48) * 1.5,
            advice: "接地速度偏快：拉平后贴着地多飘一会儿。",
        },
        {
            points: Math.max(0, Math.abs(data.centrelineOffset) - 3) * 2,
            advice: "偏离中线：五边早一点修正，用小坡度对准跑道。",
        },
        {
            points: Math.max(0, Math.abs(data.distancePastThreshold - 300) - 250) / 15,
            advice: "接地点偏差大：用减速板控制下滑道，瞄准跑道头后 200 米。",
        },
        { points: data.bounces * 15, advice: "出现弹跳：接地后保持姿态，不要推杆。" },
        {
            points: Math.max(0, Math.abs(data.crabAngle) - 4) * 3,
            advice: "带偏流角接地：拉平时蹬舵把机头对正跑道。",
        },
    ];
}

export function gradeFor(score: number): LandingReport["grade"] {
    return score >= 90 ? "优秀" : score >= 75 ? "良好" : score >= 55 ? "合格" : "需要练习";
}

export function assessLanding(
    data: LandingData,
    spec: AircraftSpec = AIRCRAFT_SPECS.c172
): LandingReport {
    const penalties =
        spec.engineKind === "none"
            ? gliderPenalties(data)
            : isLight(spec)
              ? lightPenalties(data)
              : transportPenalties(spec, data);
    const offRunwayPenalty = data.onRunway ? 0 : 50;
    const total = penalties.reduce((sum, item) => sum + item.points, offRunwayPenalty);
    const score = Math.round(Math.max(0, 100 - total));
    const worst = penalties.reduce((a, b) => (b.points > a.points ? b : a));
    const grade = gradeFor(score);
    let advice = score < 90 && worst.points > 3 ? worst.advice : "很稳的一次落地，继续保持。";
    if (!data.onRunway) advice = "没有落在跑道上：对不准时尽早复飞，重新进近。";
    return { ...data, score, grade, advice };
}

/** Follows one landing: first contact, bounces, and whether the report is ready. */
export class LandingTracker {
    private first: LandingData | null = null;
    private airborne = false;
    private lastContact = 0;
    delivered = false;

    constructor(private readonly spec: AircraftSpec = AIRCRAFT_SPECS.c172) {}

    reset(): void {
        this.first = null;
        this.airborne = false;
        this.delivered = false;
    }

    /** `heightAboveGround` in metres. A touch-and-go clears the previous landing. */
    observe(heightAboveGround: number): void {
        if (heightAboveGround > 3) this.airborne = true;
        if (heightAboveGround > 30 && this.first) {
            this.first = null;
            this.delivered = false;
        }
    }

    touchdown(event: TouchdownEvent, target: RunwayTarget): void {
        if (!this.airborne) return;
        if (this.first) {
            if (event.time - this.lastContact > 0.4) this.first.bounces += 1;
            this.lastContact = event.time;
            return;
        }
        // Score against the runway direction actually used for this landing.
        const { airport } = target;
        const end = airport.ends.reduce((a, b) =>
            Math.abs(headingDifference(a.heading, event.heading)) <=
            Math.abs(headingDifference(b.heading, event.heading))
                ? a
                : b
        );
        const { along, cross } = runwayCoordinates(end, event.position);
        this.lastContact = event.time;
        this.first = {
            runwayName: `${airport.name} ${end.designator} 跑道`,
            runwayWidth: airport.runwayWidth,
            sinkRate: event.sinkRateFeetPerMinute,
            speed: event.indicatedAirspeed,
            centrelineOffset: cross,
            distancePastThreshold: along,
            bounces: 0,
            crabAngle: event.crabAngle,
            onRunway:
                along >= 0 &&
                along <= airport.runwayLength &&
                Math.abs(cross) <= airport.runwayWidth / 2,
        };
    }

    get landed(): boolean {
        return this.first !== null;
    }

    report(): LandingReport | null {
        return this.first ? assessLanding(this.first, this.spec) : null;
    }
}
