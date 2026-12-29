/** Where the F-16's instructions differ from the other jets, including its dead stick. */
import type { AircraftSpec } from "../core/types";
import { pad, type CoachInput, type CoachPhase } from "./coach";
import { headingDifference } from "./runway";

export const isFighter = (spec: AircraftSpec) => spec.flyByWire === "fighter";

/** Null: the normal jet message fits. */
export function fighterMessage(
    spec: AircraftSpec,
    phase: CoachPhase,
    input: CoachInput
): string | null {
    const { speeds, attitudes } = spec;
    switch (phase) {
        case "lineUp":
            if (input.parkingBrake) return "按 B 松开停机刹车，然后按住 ↑ 推满油门（开加力）";
            return "按住 ↑ 推满油门，超过 85% 点加力；用 Q / E 保持中线";
        case "takeoffRoll":
            return input.indicatedAirspeed < speeds.rotate - 3
                ? `保持中线，${speeds.rotate} 节抬轮（加力起飞很快）`
                : `抬轮：按住 S 到抬头约 ${attitudes.rotation} 度，不要超过 ${attitudes.tailStrike} 度`;
        case "climb":
            if (input.gearDown && input.verticalSpeed > 200) {
                return `马上收起落架（J），${speeds.maximumGearExtended} 节以前收完`;
            }
            return `爬升航向 ${pad(input.runwayHeading)}，速度 ${speeds.initialClimb} 节；不用加力时把油门收到 85% 以下`;
        case "flare":
            return input.autopilot
                ? "自动拉平中"
                : `拉平：收油门到慢车，轻轻带杆到抬头约 ${attitudes.flare} 度`;
        case "rollout":
            if (input.groundSpeed < 3) return "落地完成。按退格键再来一次";
            return "保持中线，油门收到慢车，按住空格刹车";
        default:
            return null;
    }
}

/** A fighter may bank and descend steeply: only what really matters close to the ground. */
export function fighterWarning(spec: AircraftSpec, input: CoachInput): string {
    const airborne = !input.onGround;
    const speed = input.indicatedAirspeed;
    const height = input.heightFeet;
    const sink = -input.verticalSpeed;
    if (airborne && input.stallWarning > 0.6) return "迎角过大：松杆";
    if (airborne && height < 3000 && sink > Math.max(1500, height * 5)) {
        return "下沉率过大：拉起";
    }
    if (input.onGround && (input.pitch ?? 0) > attitudeLimit(spec) && speed > 40) {
        return "机尾快擦地了：松一点杆";
    }
    if (airborne && height < 300 && Math.abs(input.bank) > 45) return "坡度过大：改平机翼";
    const gearLimit = spec.speeds.maximumGearExtended;
    if (airborne && input.gearDown && gearLimit && speed > gearLimit + 2) {
        return `起落架超速：限制 ${gearLimit} 节`;
    }
    if (airborne && input.gearDown === false && height < 500 && input.verticalSpeed < -200) {
        return "起落架没有放下：按 J";
    }
    if (input.onGround && input.parkingBrake && input.throttle > 0.3) return "停机刹车还拉着";
    return "";
}

const attitudeLimit = (spec: AircraftSpec) => spec.attitudes.tailStrike - 1.5;

/** Instructions for gliding back after the only engine has stopped. */
export function fighterGlide(spec: AircraftSpec, input: CoachInput, reject: boolean): string {
    const { speeds } = spec;
    if (input.onGround) {
        if (input.groundSpeed < 3) return "飞机停住了。按退格键再来一次";
        return reject ? "中断起飞：收油门，踩刹车（空格）" : "保持中线，踩刹车（空格）";
    }
    const alongside = input.along > -200 && input.along < input.runwayLength;
    if (input.heightFeet < 150) {
        return input.gearDown ? "拉平，机翼放平接地" : "放起落架（J），拉平接地";
    }
    const lined =
        Math.abs(headingDifference(input.heading, input.bearing)) < 25 && input.distance < 6;
    const gear = input.gearDown
        ? "起落架已放下"
        : input.heightFeet < 1200 || (alongside && lined)
          ? "现在放起落架（J）"
          : "起落架晚点放";
    if (input.distance < 1 && input.heightFeet > 1500) {
        return `高度有余：绕着跑道下高度，保持 ${speeds.glide} 节`;
    }
    const turn = headingDifference(input.heading, input.bearing);
    const steer = Math.abs(turn) > 20 ? `${turn > 0 ? "右" : "左"}转（坡度约 45 度）` : "";
    return (
        `保持 ${speeds.glide} 节滑翔，${steer}飞回跑道：` +
        `航向 ${pad(input.bearing)}，${input.distance.toFixed(1)} 海里；${gear}`
    );
}
