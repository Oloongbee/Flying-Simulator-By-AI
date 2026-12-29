/** Result cards of the thermal climb and of the cable break exercise. */
import type { CrashReason } from "../core/types";
import type { Report } from "./reports";
import { gradeFor, type LandingReport } from "./scoring";

export const GLIDER_CRASH_MESSAGES: Partial<Record<CrashReason, string>> = {
    hardLanding: "接地太重。离地约 5 米开始轻轻带杆拉平，让速度慢慢掉下来。",
    wingStrike: "高速时翼尖触地。翼展 17 米，低空坡度要小，滑跑中用副翼保持机翼水平。",
    overstress: "过载超限，机体解体。拉起时要柔和。",
    overspeed: "超过极限速度，机体解体。俯冲时打开减速板。",
};

const card = (title: string, score: number, rows: [string, string][], advice: string) => {
    const rounded = Math.round(Math.max(0, Math.min(100, score)));
    return { title, score: rounded, grade: gradeFor(rounded), rows, advice };
};

export interface ClimbData {
    /** Metres. */
    gain: number;
    /** Seconds. */
    time: number;
    /** m/s. */
    best: number;
}

export function climbCard({ gain, time, best }: ClimbData): Report {
    const average = gain / Math.max(1, time);
    const advice =
        average > 1.3
            ? "盘旋得很稳，一直待在气流中心附近。"
            : "想爬得更快：坡度保持 40 度，哪一侧升降表叫得更急，就往那一侧挪一点。";
    return card(
        "热气流盘旋",
        55 + 30 * average,
        [
            ["增加高度", `${Math.round(gain / 0.3048)} 英尺`],
            ["用时", `${Math.floor(time / 60)} 分 ${Math.round(time % 60)} 秒`],
            ["平均爬升", `${average.toFixed(1)} 米/秒`],
            ["最好爬升", `${best.toFixed(1)} 米/秒`],
        ],
        advice
    );
}

export type BreakChoice = "straight" | "circuit" | "either";

/** What a sensible pilot does: metres and feet at the moment of the break. */
export function breakDecision(feet: number, along: number, runwayLength: number): BreakChoice {
    if (feet < 250) return "straight";
    // With the air brakes the glider comes down about 1 in 8, then rolls out.
    return along + feet * 0.3048 * 8 + 200 < runwayLength ? "either" : "circuit";
}

export interface BreakData {
    feet: number;
    expected: BreakChoice;
    turnedBack: boolean;
    /** Knots, slowest in the air after the break. */
    slowest: number;
}

const CHOICES = { straight: "直线落地", circuit: "缩短航线返场", either: "直线或缩短航线都可以" };

export function cableBreakCard(data: BreakData, landing: LandingReport): Report {
    const flown = data.turnedBack ? "circuit" : "straight";
    const right = data.expected === "either" || data.expected === flown;
    const slow = Math.max(0, 45 - data.slowest);
    const deductions =
        (right ? 0 : 40) +
        slow * 3 +
        Math.max(0, landing.sinkRate - 200) / 10 +
        (landing.onRunway ? 0 : 20) +
        landing.bounces * 10;
    let advice = "处置正确：先推头保住速度，再决定往哪里落。";
    if (!right) {
        advice =
            data.expected === "straight"
                ? "高度这么低不能转弯：推头保速，放减速板，直接落在正前方。"
                : "前面跑道不够长：应当推头保速后做缩短航线回来。";
    } else if (slow > 0) {
        advice = "断绳时机头很高，速度掉得快：第一件事是推杆，让速度回到 55 节。";
    }
    return card(
        "断绳处置",
        100 - deductions,
        [
            ["断绳高度", `${Math.round(data.feet)} 英尺`],
            ["正确做法", CHOICES[data.expected]],
            ["你的选择", CHOICES[flown]],
            ["断绳后最低速度", `${Math.round(data.slowest)} 节`],
            ["接地下沉率", `${Math.round(landing.sinkRate)} 英尺/分`],
            ["落地位置", landing.onRunway ? "跑道上" : "场外"],
        ],
        advice
    );
}
