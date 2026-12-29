/** Instructions for the glider: winch launch, circuit and thermalling. */
import type { CoachInput, CoachOutput, CoachPhase } from "./coach";
import { headingDifference } from "./runway";

const pad = (heading: number) => String(Math.round((heading + 360) % 360) || 360).padStart(3, "0");

function warning(input: CoachInput): string {
    const airborne = !input.onGround && input.heightFeet > 5;
    if (airborne && input.stallWarning > 0.5) return "失速：松杆推头";
    if (airborne && input.glider?.winch === "pulling" && input.indicatedAirspeed > 81) {
        return "超过绞盘限速 81 节：按回车脱钩";
    }
    if (airborne && input.indicatedAirspeed > 135) return "超速：打开减速板，缓缓拉起";
    if (airborne && input.heightFeet < 300 && Math.abs(input.bank) > 35) return "低空坡度过大";
    return "";
}

function launch(input: CoachInput): string {
    const view = input.glider!;
    if (view.winch === "ready") return "按回车键发出开始信号，手放在杆上，脚踩住舵";
    if (view.winch === "signal") return `拉紧绳索……${view.countdown}`;
    if (input.onGround) return "绞盘拉动：用 A / D 保持机翼水平";
    if (input.heightFeet < 150) return "刚离地：保持小仰角，不要猛拉杆";
    if (input.indicatedAirspeed > 70) return "速度偏快：轻轻带杆抬头";
    if (input.indicatedAirspeed < 50) return "速度偏慢：少带一点杆";
    return "保持约 40 度爬升，速度 55 到 60 节；绳角变陡时按回车脱钩";
}

/** Feet needed to glide home with a margin, at about 1 in 20 into the pattern. */
function heightToReturn(input: CoachInput): number {
    return 300 + (input.distance * 1852 * 3.28084) / 22;
}

function thermal(input: CoachInput): string {
    const view = input.glider!;
    if (view.shift) return "这一侧上升更强，改平一秒再转";
    if (view.vario > 0.3) return "左转盘旋，坡度 40 度，速度 45 节";
    return `下沉中：保持左转找上升气流，目标 ${view.goal} 英尺，看头顶的积云`;
}

function circuit(input: CoachInput, phase: CoachPhase): string {
    const speed = input.indicatedAirspeed;
    const side = input.patternSide > 0 ? "右" : "左";
    const heading = input.runwayHeading;
    if (input.onGround) {
        if (input.groundSpeed < 2) return "落地完成。按退格键再来一次";
        return "保持机翼水平，按住空格刹车";
    }
    const relative = Math.abs(headingDifference(heading, input.heading));
    const lined =
        relative < 35 && input.along < 300 && Math.abs(input.cross) < 100 - input.along * 0.2;
    if (input.heightFeet < 15) return "拉平：轻轻带杆，让飞机自己接地";
    if (lined && input.fieldHeightFeet < 700) {
        if (input.heightFeet < 40) return "准备拉平，减速板保持不动";
        const brake = input.fieldHeightFeet > 150 + Math.max(0, -input.along) * 0.4;
        const advice = brake ? "偏高：减速板开大（F）" : "偏低：收减速板（R）";
        return `五边：速度 53 节，减速板半开；${advice}`;
    }
    const overRunway = relative < 35 && input.along >= 300 && Math.abs(input.cross) < 60;
    if (overRunway && input.fieldHeightFeet < 550 && input.verticalSpeed < 0) {
        return "已到跑道上空还偏高：减速板全开（F），保持 53 节，落在前面";
    }
    if (phase === "cruise" && input.fieldHeightFeet < heightToReturn(input)) {
        return `高度不够，直接转向跑道：航向 ${pad(input.bearing)}`;
    }
    if (input.fieldHeightFeet > 900) {
        const at = `${pad(input.bearing)}，距离 ${input.distance.toFixed(1)} 海里`;
        return `高度充足：在上风处盘旋，700 英尺进三边。跑道方向 ${at}`;
    }
    if (input.along < -150 && relative > 45) {
        return `四边转五边：向${side}转到航向 ${pad(heading)}，速度 54 节`;
    }
    if (relative > 120) {
        return `三边：航向 ${pad(heading + 180)}，速度 ${speed > 60 ? "减到 " : ""}55 节，过跑道头后转弯`;
    }
    return `700 英尺关键点：向${side}侧平行跑道飞三边，航向 ${pad(heading + 180)}`;
}

/** Until the glider has turned back; from then on it flies a normal, shortened circuit. */
function cableJustBroke(input: CoachInput): boolean {
    if (input.glider!.winch !== "broken" || input.onGround || input.heightFeet <= 15) return false;
    const turned = Math.abs(headingDifference(input.runwayHeading, input.heading));
    return input.glider!.winchTime < 25 && turned < 60;
}

export function gliderCoach(input: CoachInput, phase: CoachPhase): CoachOutput {
    const view = input.glider!;
    const output = { phase, warning: warning(input), message: "" };
    if (view.winch === "ready" || view.winch === "signal" || view.winch === "pulling") {
        output.message = launch(input);
    } else if (cableJustBroke(input)) {
        if (view.winchTime < 6) output.warning ||= "绳断了：先推头，保持 55 节";
        output.message =
            input.fieldHeightFeet < 250
                ? "高度低：不要转弯，放减速板，落在正前方"
                : "看清前面跑道：够长就直线落地，不够就缩短航线返场";
    } else if (view.scenario === "thermal" && input.fieldHeightFeet > 700) {
        output.message = thermal(input);
    } else if (view.scenario === "freeFlight" && input.fieldHeightFeet > 900) {
        output.message =
            view.vario > 0.3
                ? "有上升气流：左转盘旋，坡度 40 度，速度 45 节"
                : "到积云下面找上升气流；气流之间飞快一些，约 60 节";
    } else {
        output.message = circuit(input, phase);
    }
    return output;
}
