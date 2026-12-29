/** Instructions for an engine failure, a go-around and the decision height. */
import type { AircraftSpec } from "../core/types";
import { cleanSpeed, isLight } from "./aircraft-profile";
import type { CoachInput, CoachOutput } from "./coach";
import type { SightStage } from "./decision";
import { fighterGlide, isFighter } from "./coach-fighter";
import { decisionSpeed } from "./failures";

export interface EmergencyView {
    failure: {
        /** Counted from the left, starting at 1. */
        number: number;
        /** -1: the failed engine is on the left. */
        side: -1 | 1;
        reject: boolean;
        /** Seconds since the failure. */
        age: number;
    } | null;
    sight: SightStage | null;
    goingAround: boolean;
    /** A go-around was flown and no new final approach has begun. */
    wentAround: boolean;
    /** The coach line of the aerobatics scenario. */
    aerobatics?: string;
}

type Failure = NonNullable<EmergencyView["failure"]>;

const SIGHT_CALLS: Record<SightStage, string> = {
    approaching: "接近决断高度：找跑道灯光",
    visible: "看见跑道，继续",
    missed: "看不见跑道，复飞：按 O",
};

/** Base warnings that stay more urgent than anything here. */
const URGENT = /^(失速|下沉率|机尾|迎角)/;

function gliding(input: CoachInput, failure: Failure): [string, string] {
    if (input.onGround) {
        if (input.groundSpeed < 3) return ["已停住。按退格键再来一次", ""];
        const stop = failure.reject
            ? "中断起飞：收油门，踩刹车（空格）"
            : "保持直行，踩刹车（空格）";
        return [stop, failure.reject ? "发动机停车" : ""];
    }
    if (input.heightFeet < 100) return ["收油门，带杆拉平，机翼放平接地", "发动机停车"];
    return ["保持 68 节滑翔，直前迫降，不要掉头", "发动机停车"];
}

/** Message and warning for a turbine aircraft with a failed engine; null: the normal coach. */
function engineOut(
    spec: AircraftSpec,
    input: CoachInput,
    failure: Failure
): [string | null, string] {
    const rudder = failure.side < 0 ? "蹬右舵（E）" : "蹬左舵（Q）";
    const announce = `${failure.number} 号发动机停车：${rudder}保持方向`;
    const low = input.fieldHeightFeet < 1000;
    const bank = !input.onGround && input.heightFeet < 500 && Math.abs(input.bank) > 15;
    const warning = bank && failure.age > 3 ? "坡度超过 15 度：改平机翼" : low ? announce : "";
    if (input.onGround) {
        if (failure.reject) {
            if (input.groundSpeed < 3) return ["飞机停住了。按退格键再来一次", ""];
            const reverse = spec.reverseThrust ? "，反推（Y）" : "";
            return [`中断起飞：收油门，踩刹车（空格）${reverse}`, announce];
        }
        // Still rolling before lift-off; after a landing the normal coach talks.
        const rolling = input.throttle > 0.5 && input.indicatedAirspeed > decisionSpeed(spec) - 15;
        if (!rolling) return [null, ""];
        return [`继续起飞：保持方向，${spec.speeds.rotate} 节抬轮`, announce];
    }
    const climbing = input.verticalSpeed > 100;
    if (input.gearDown && climbing && low) return ["正爬升率：收起落架（J）", warning];
    if (input.fieldHeightFeet < spec.heights.retractFlaps && input.verticalSpeed > -300) {
        const speed = spec.speeds.initialClimb;
        return [`保持方向直线爬升，速度 ${speed} 节，坡度不超过 15 度`, warning];
    }
    if (low && (input.flapLever ?? 0) > 0.5 && !input.gearDown) {
        return [`加速到 ${cleanSpeed(spec)} 节，逐级收襟翼（R），然后回场落地`, warning];
    }
    return [null, warning];
}

function goAroundCall(spec: AircraftSpec, input: CoachInput): string {
    const { speeds, flaps, attitudes } = spec;
    const lever = input.flapLever ?? input.flapAngle;
    if (isLight(spec)) {
        if (lever > 20.5) return "复飞：油门加满，带杆，襟翼收到 20 度（R）";
        return `复飞：油门加满，保持 ${speeds.initialClimb} 节爬升`;
    }
    const pitch = input.autopilot ? "" : `，抬头约 ${attitudes.climb} 度`;
    if (spec.flapDetents.length > 1 && lever >= flaps.landing - 0.5)
        return `复飞：襟翼收一档（R）${pitch}`;
    if (input.gearDown && input.verticalSpeed > 100) return "正爬升率：收起落架（J）";
    return `复飞：保持方向爬升，速度 ${speeds.initialClimb} 节${pitch}`;
}

export function emergencyCoach(
    spec: AircraftSpec,
    input: CoachInput,
    base: CoachOutput
): CoachOutput {
    const view = input.emergency;
    if (!view) return base;
    let { message, warning } = base;
    if (view.aerobatics && !input.onGround) return { ...base, message: view.aerobatics };
    const override = (next: string) => {
        if (!URGENT.test(base.warning)) warning = next;
    };
    if (view.failure) {
        if (isFighter(spec)) {
            message = fighterGlide(spec, input, view.failure.reject);
            override(
                input.onGround
                    ? "发动机停车"
                    : input.fieldHeightFeet < 1000 &&
                        input.indicatedAirspeed < spec.speeds.final + 20
                      ? "发动机停车：机头放低保持速度"
                      : "发动机停车"
            );
        } else if (isLight(spec)) {
            const [text, alarm] = gliding(input, view.failure);
            message = text;
            override(alarm);
        } else {
            const [text, alarm] = engineOut(spec, input, view.failure);
            message = text ?? message;
            if (alarm) override(alarm);
        }
    }
    if (view.goingAround && !input.onGround && input.fieldHeightFeet < 1000) {
        message = goAroundCall(spec, input);
    } else if (view.sight && !input.onGround) {
        message = SIGHT_CALLS[view.sight];
    } else if (view.wentAround && !input.onGround && base.phase === "cruise") {
        const height = spec.heights.pattern;
        message = `复飞完成：爬到 ${height} 英尺，再绕回来重新进近`;
    }
    return { ...base, message, warning };
}
