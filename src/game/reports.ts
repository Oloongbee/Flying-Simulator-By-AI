/** Result cards: landing, rejected take-off, continued take-off and go-around. */
import { gradeFor, type LandingReport } from "./scoring";

export interface Report {
    title: string;
    grade: string;
    score: number;
    rows: [string, string][];
    advice: string;
}

const metres = (value: number) => `${Math.round(value)} 米`;
const knots = (value: number) => `${Math.round(value)} 节`;

const touchdownPoint = (distance: number) =>
    `跑道头${distance < 0 ? "前" : "后"} ${Math.abs(Math.round(distance))} 米`;

function card(title: string, deductions: number, rows: [string, string][], advice: string): Report {
    const score = Math.round(Math.max(0, Math.min(100, 100 - deductions)));
    return { title, score, grade: gradeFor(score), rows, advice };
}

export function landingCard(report: LandingReport, title = "落地评分"): Report {
    const offset = Math.abs(report.centrelineOffset).toFixed(1);
    const side = report.centrelineOffset > 0 ? "偏右" : "偏左";
    return {
        title: `${title}　${report.runwayName}`,
        grade: report.grade,
        score: report.score,
        rows: [
            ["接地下沉率", `${Math.round(report.sinkRate)} 英尺/分`],
            ["接地速度", `${Math.round(report.speed)} 节`],
            ["偏离中线", `${side} ${offset} 米`],
            ["接地点", touchdownPoint(report.distancePastThreshold)],
            ["弹跳次数", `${report.bounces} 次`],
            ["偏流角", `${Math.abs(report.crabAngle).toFixed(1)} 度`],
        ],
        advice: report.advice,
    };
}

export interface LandingContext {
    /** Only in the low visibility scenario: was the runway in sight at the decision height? */
    inSightAtDecision: boolean | null;
    /** No engine left. */
    enginesOut: boolean;
    /** Knots; a forced landing slower than this is not too fast. */
    glideSpeed: number;
    /** A jet without its engine is judged as a forced landing even on the runway. */
    deadStick?: boolean;
}

const rescore = (report: LandingReport, change: number, advice: string): LandingReport => {
    const score = Math.round(Math.max(0, Math.min(100, report.score + change)));
    return { ...report, score, grade: gradeFor(score), advice };
};

/** Off the runway without an engine only a gentle, slow touchdown counts, not where it was. */
function forcedLanding(report: LandingReport, glideSpeed: number): LandingReport {
    const hard = Math.max(0, report.sinkRate - 200) / 10;
    const fast = Math.max(0, report.speed - glideSpeed) * 1.5;
    const score = Math.round(Math.max(0, 100 - hard - fast - report.bounces * 10));
    let advice = "发动机停车后直前迫降是对的，接地也很稳。";
    if (hard > 10) advice = "直前迫降是对的，但接地偏重：离地约 5 米开始带杆，让速度慢慢掉下来。";
    else if (fast > 5) advice = "直前迫降是对的，但接地偏快：拉平后多等一会儿再接地。";
    return { ...report, runwayName: "场外", score, grade: gradeFor(score), advice };
}

/** Applies the decision and forced-landing rules on top of the normal assessment. */
export function adjustLanding(report: LandingReport, context: LandingContext): Report {
    let result = report;
    let title = "落地评分";
    if (context.enginesOut && !result.onRunway) {
        title = "迫降评分";
        result = forcedLanding(result, context.glideSpeed);
    } else if (context.enginesOut && context.deadStick) {
        title = "无动力着陆评分";
        const { runwayName } = result;
        const advice = "发动机停车后滑回跑道落地，处置正确。注意接地不要太重。";
        result = { ...forcedLanding(result, context.glideSpeed), runwayName, advice };
    }
    if (context.inSightAtDecision === false) {
        const advice = "扣 30 分：决断高度 200 英尺时看不见跑道，应当立即复飞（按 O）。";
        result = rescore(result, -30, advice);
    } else if (context.inSightAtDecision) {
        result = { ...result, advice: `决断正确：看见跑道后才继续。${result.advice}` };
    }
    const card = landingCard(result, title);
    if (title === "迫降评分") {
        card.rows = card.rows.filter(([name]) => name !== "偏离中线" && name !== "接地点");
    }
    return card;
}

export interface RejectData {
    failureSpeed: number;
    decisionSpeed: number | null;
    /** Seconds from the failure until the throttle moves back; null when it never did. */
    reaction: number | null;
    highestSpeed: number;
    offset: number;
    remaining: number;
    correct: boolean;
}

export function rejectedCard(data: RejectData): Report {
    const reaction = data.reaction ?? 10;
    const deductions =
        Math.max(0, reaction - 1.5) * 12 +
        Math.max(0, data.offset - 5) * 2 +
        (data.correct ? 0 : 40) +
        (data.remaining < 0 ? 60 : 0);
    const limit = data.decisionSpeed === null ? "地面上" : knots(data.decisionSpeed);
    const rows: [string, string][] = [
        ["停车时速度", knots(data.failureSpeed)],
        ["决断速度", limit],
        [
            "收油门反应时间",
            data.reaction === null ? "没有收油门" : `${data.reaction.toFixed(1)} 秒`,
        ],
        ["最高速度", knots(data.highestSpeed)],
        ["最大偏离中线", metres(data.offset)],
        ["剩余跑道", data.remaining < 0 ? "冲出跑道" : metres(data.remaining)],
        ["决断", data.correct ? "正确：应当中断" : "错误：超过决断速度应当继续起飞"],
    ];
    let advice = "干净利落的中断起飞。";
    if (!data.correct) advice = "超过决断速度后剩下的跑道可能不够停下：继续起飞，空中再处理。";
    else if (data.remaining < 0) advice = "冲出了跑道：收油门、踩死刹车、开反推要一气呵成。";
    else if (reaction > 2.5) advice = "反应慢了：滑跑时手放在油门上，一有故障立刻收光。";
    else if (data.offset > 10) advice = "方向偏得多：停车的一侧拖着机头，早点蹬舵。";
    return card("中断起飞", deductions, rows, advice);
}

export interface ContinueData {
    headingError: number;
    offset: number;
    lowestSpeed: number;
    targetSpeed: number;
    correct: boolean;
}

export function continuedCard(data: ContinueData): Report {
    const slow = data.targetSpeed - 15 - data.lowestSpeed;
    const deductions =
        Math.max(0, data.headingError - 8) * 1.5 +
        Math.max(0, data.offset - 60) / 10 +
        Math.max(0, slow) * 2 +
        (data.correct ? 0 : 40);
    const rows: [string, string][] = [
        ["决断", data.correct ? "正确：继续起飞" : "错误：低于决断速度应当中断"],
        ["最大航向偏差", `${Math.round(data.headingError)} 度`],
        ["最大偏离中线", metres(data.offset)],
        ["最低速度", knots(data.lowestSpeed)],
    ];
    let advice = "方向和速度都控制得很好。按“继续”飞五边回场落地。";
    if (!data.correct) advice = "决断速度之前停车要中断起飞：收油门、刹车、反推。";
    else if (data.headingError > 15) advice = "方向偏得多：发动机一停就向工作发动机一侧蹬舵。";
    else if (slow > 0) advice = "速度偏低：机头放低一点，保住速度比爬得快要紧。";
    return card("单发继续起飞", deductions, rows, advice);
}

export interface GoAroundData {
    lowestHeight: number;
    heightLost: number;
    /** Null on a clear day. */
    inSight: boolean | null;
    lowestSpeed: number;
    approachSpeed: number;
}

export function goAroundCard(data: GoAroundData): Report {
    const slow = data.approachSpeed - 8 - data.lowestSpeed;
    const deductions = Math.max(0, data.heightLost - 60) * 0.3 + Math.max(0, slow) * 3;
    const deviation = data.lowestSpeed - data.approachSpeed;
    const sight = data.inSight === null ? "天气良好" : data.inSight ? "看得见" : "看不见";
    const rows: [string, string][] = [
        ["最低高度", `${Math.round(data.lowestHeight)} 英尺`],
        ["决断后掉高度", `${Math.round(data.heightLost)} 英尺`],
        ["决断时跑道", sight],
        ["最低速度与进近速度差", `${deviation >= 0 ? "+" : "−"}${knots(Math.abs(deviation))}`],
    ];
    let advice = "复飞干脆利落。";
    if (data.inSight === false) advice = "决断正确：看不见跑道就复飞。";
    if (data.heightLost > 150) advice = "掉高度偏多：加满油门的同时就带杆抬头。";
    else if (slow > 0) advice = "速度掉得多：抬头到复飞姿态即可，不要拉过头。";
    return card("复飞", deductions, rows, advice);
}
