/** Instructions and warnings for the King Air and the jets; all numbers come from the spec. */
import type { AircraftSpec } from "../core/types";
import { cleanSpeed, flapSpeedLimit, isJet } from "./aircraft-profile";
import { pad, type CoachInput, type CoachPhase, type CoachPlan } from "./coach";
import { fighterMessage, fighterWarning, isFighter } from "./coach-fighter";

export function transportWarning(spec: AircraftSpec, input: CoachInput): string {
    if (isFighter(spec)) return fighterWarning(spec, input);
    const airborne = !input.onGround;
    const speed = input.indicatedAirspeed;
    const height = input.heightFeet;
    const sink = -input.verticalSpeed;
    const powered = input.engineRunning;
    if (airborne && input.stallWarning > 0.25) {
        return powered ? "失速警告：松杆推头，油门加满" : "失速警告：松杆推头";
    }
    if (airborne && ((height < 500 && sink > 1100) || (height < 1500 && sink > 2000))) {
        return powered ? "下沉率过大：加油门，带杆" : "下沉太快：轻轻带杆";
    }
    if (input.onGround && (input.pitch ?? 0) > spec.attitudes.tailStrike - 1.5 && speed > 40) {
        return "机尾快擦地了：松一点杆";
    }
    if (airborne && Math.abs(input.bank) > 35) return "坡度过大：改平机翼";
    const mach = spec.speeds.maximumMach;
    if (speed > spec.speeds.neverExceed || (mach && (input.mach ?? 0) > mach)) {
        return "超速：收油门，缓缓拉起";
    }
    const flapLimit = flapSpeedLimit(spec, input.flapAngle);
    if (flapLimit && speed > flapLimit + 2) return `襟翼超速：限制 ${flapLimit} 节，减速或收襟翼`;
    const gearLimit = spec.speeds.maximumGearExtended;
    if (airborne && input.gearDown && gearLimit && speed > gearLimit + 2) {
        return `起落架超速：限制 ${gearLimit} 节`;
    }
    if (airborne && input.gearDown === false && height < 700 && input.verticalSpeed < -200) {
        return "起落架没有放下：按 J";
    }
    if (airborne && !input.engineRunning) return `发动机停车：保持 ${spec.speeds.glide} 节`;
    if (input.onGround && input.parkingBrake && input.throttle > 0.3) return "停机刹车还拉着";
    return "";
}

/** Asks for the next flap detent towards `degrees`, respecting its speed limit. */
function flapCall(spec: AircraftSpec, input: CoachInput, degrees: number): string {
    const lever = input.flapLever ?? input.flapAngle;
    if (lever >= degrees - 0.5) return "";
    const next = spec.flapDetents.find((detent) => detent.degrees > lever + 0.5);
    if (!next) return "";
    const limit = next.maximumSpeed;
    if (limit && input.indicatedAirspeed > limit - 5) {
        return `减到 ${limit - 10} 节以下再放襟翼 ${next.label}`;
    }
    return `放襟翼 ${next.label}（F）`;
}

const join = (...parts: string[]) => parts.filter(Boolean).join("；");

function armCall(spec: AircraftSpec, input: CoachInput): string {
    return spec.speedBrake && !isFighter(spec) && !input.spoilersArmed ? "预位地面扰流板（U）" : "";
}

function finalMessage(spec: AircraftSpec, input: CoachInput): string {
    const { speeds, flaps } = spec;
    const speed = input.indicatedAirspeed;
    const height = input.heightFeet;
    const gear = input.gearDown === false ? "放起落架（J）" : "";
    if (height < 500 && height > 60) {
        const unstable =
            gear !== "" ||
            input.flapAngle < flaps.landing - 1 ||
            speed > speeds.final + 15 ||
            speed < speeds.final - 5 ||
            input.verticalSpeed < -1100 ||
            Math.abs(input.bank) > 15 ||
            Math.abs(input.cross) > input.runwayWidth;
        if (unstable) return "进近不稳定，复飞：油门加满，带杆，正爬升后收起落架";
        if (height > 350) return `500 英尺：进近稳定。保持 ${speeds.final} 节`;
    }
    const lateral =
        Math.abs(input.cross) < input.runwayWidth / 4
            ? ""
            : input.cross > 0
              ? "向左修正"
              : "向右修正";
    const flap = flapCall(spec, input, flaps.landing);
    const target = input.flapAngle < flaps.landing - 1 ? speeds.base : speeds.final;
    const slope = (input.distance * 1852 + 350) * Math.tan((3 * Math.PI) / 180) * 3.28084;
    const error = input.fieldHeightFeet - slope;
    let vertical = "";
    if (!input.autopilot && input.distance > 1.5) {
        if (error > 300) vertical = "偏高：收油门，下沉快一点";
        else if (error < -300) vertical = "偏低：加油门，先平飞";
    }
    if (input.autopilot && input.distance < 3 && error > 300) {
        return "太高，来不及截获下滑道：按 Z 断开自动驾驶，复飞重来";
    }
    const thrust = isJet(spec) && Math.abs(speed - target) > 8 ? "推力反应慢，油门提前动" : "";
    return join(
        `五边：速度 ${target} 节`,
        gear,
        flap,
        armCall(spec, input),
        lateral,
        vertical,
        thrust
    );
}

function climbMessage(spec: AircraftSpec, input: CoachInput): string {
    if (spec.retractableGear && input.gearDown && input.verticalSpeed > 200) {
        return "正爬升率：收起落架（J）";
    }
    const { heights, speeds, attitudes } = spec;
    if (input.fieldHeightFeet < heights.retractFlaps) {
        return `抬头约 ${attitudes.climb} 度，保持 ${speeds.initialClimb} 节爬升`;
    }
    if ((input.flapLever ?? input.flapAngle) > 0.5) {
        return `加速到 ${cleanSpeed(spec)} 节，按 R 逐级收襟翼`;
    }
    return `保持爬升，航向 ${pad(input.runwayHeading)}，速度不超过 250 节`;
}

function automationMessage(spec: AircraftSpec, input: CoachInput, plan: CoachPlan): string {
    const { speeds, flaps } = spec;
    if (!input.autopilot) return "按 Z 接通自动驾驶和自动油门（动杆超过一点就会断开）";
    if (plan === "autopilotPattern") {
        return "[ ] 改航向，- = 改高度，; ' 改速度；飞到五边外侧后按 X 预位进近";
    }
    if (!input.approachArmed) return "按 X 预位进近：飞机会自动截获航道和下滑道";
    const gear = input.gearDown === false && input.distance < 8 ? "放起落架（J）" : "";
    const flap = input.distance < 9 ? flapCall(spec, input, flaps.landing) : "";
    const goal = input.distance < 8 ? speeds.final : speeds.base;
    const slow = (input.targetSpeed ?? 0) > goal + 3 ? `按 ; 把目标速度调到 ${goal} 节` : "";
    const arm = input.distance < 6 ? armCall(spec, input) : "";
    if (input.heightFeet < 500 && !gear && !flap) return "自动着陆：手放在杆上但不要动";
    return join("进近已预位", slow, flap, gear, arm);
}

export function transportMessage(
    spec: AircraftSpec,
    plan: CoachPlan,
    phase: CoachPhase,
    input: CoachInput,
    flown: boolean
): string {
    const { speeds, flaps, heights, attitudes } = spec;
    const side = input.patternSide > 0 ? "右" : "左";
    const speed = input.indicatedAirspeed;
    const heading = input.runwayHeading;
    const turn = input.patternSide * 90;
    const automated = plan === "autoland" || plan === "autopilotPattern";
    if (isFighter(spec) && !(automated && phase === "climb")) {
        const own = fighterMessage(spec, phase, input);
        if (own) return own;
    }
    switch (phase) {
        case "engineStart":
            if (flown) return "飞行结束。按退格键再来一次";
            if (!input.battery) return "按 K 接通电源（或用鼠标点头顶面板的开关）";
            return `按住 I 键启动发动机${isJet(spec) ? "，点火后再等十几秒转速才稳定" : ""}`;
        case "taxi":
            if (!input.electricsOn && input.groundSpeed < 3) return "点开发电机和航电开关";
            if (input.groundSpeed > 30) return "滑行太快：收油门，按空格点刹车";
            return `${input.parkingBrake ? "松开停机刹车（B），" : ""}小油门滑向跑道，Q / E 转向，速度不超过 20 节`;
        case "lineUp": {
            const flap = flapCall(spec, input, flaps.takeoff);
            if (flap) return `起飞前${flap}`;
            if (input.parkingBrake) return "按 B 松开停机刹车，然后按住 ↑ 推到起飞推力";
            const wait = isJet(spec) ? "（推力要六七秒才到位）" : "";
            return `油门加满${wait}，用 Q / E 保持中线`;
        }
        case "takeoffRoll":
            return speed < speeds.rotate - 3
                ? `保持中线，${speeds.rotate} 节抬轮`
                : `抬轮：轻拉杆到 ${attitudes.rotation} 度，不要超过 ${attitudes.tailStrike} 度`;
        case "climb":
            return automated && !input.autopilot && input.heightFeet > 500
                ? join(climbMessage(spec, input), "按 Z 接通自动驾驶")
                : climbMessage(spec, input);
        case "crosswind":
            return join(
                `一边转二边：向${side}转到航向 ${pad(heading + turn)}，爬到 ${heights.pattern} 英尺`,
                (input.flapLever ?? 0) > flaps.pattern ? "收襟翼（R）" : ""
            );
        case "downwind": {
            const abeam = input.along < input.runwayLength / 2;
            return join(
                `三边：航向 ${pad(heading + 180)}，高度 ${heights.pattern} 英尺，` +
                    `速度 ${speeds.pattern} 节`,
                input.autopilot && !abeam && (input.targetSpeed ?? 999) < speeds.pattern - 5
                    ? `按 ' 把目标速度加到 ${speeds.pattern} 节`
                    : "",
                abeam ? flapCall(spec, input, flaps.pattern) : "",
                abeam && input.gearDown === false ? "过跑道头：放起落架（J）" : ""
            );
        }
        case "base":
            return join(
                `四边：向${side}转到 ${pad(heading - turn)}，减到 ${speeds.base} 节`,
                flapCall(spec, input, flaps.base),
                input.gearDown === false ? "放起落架（J）" : ""
            );
        case "final":
            return plan === "autoland"
                ? automationMessage(spec, input, plan)
                : finalMessage(spec, input);
        case "flare":
            return input.autopilot
                ? "自动拉平中。接地后按住 Y 开反推"
                : `拉平：收油门到慢车，抬头约 ${attitudes.flare} 度，不要拉太高`;
        case "rollout": {
            if (input.groundSpeed < 3) return "落地完成。按退格键再来一次";
            const reverse =
                spec.reverseThrust && input.groundSpeed > 60 ? "按住 Y 开反推" : "收反推";
            return join("保持中线，油门收到慢车", reverse, "按住空格刹车");
        }
        case "cruise":
            if (automated) return automationMessage(spec, input, plan);
            return `飞向目标跑道：航向 ${pad(input.bearing)}，距离 ${input.distance.toFixed(1)} 海里`;
    }
}
