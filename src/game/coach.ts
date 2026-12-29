/** Flight-phase state machine that gives one short instruction and urgent warnings. */
import { AIRCRAFT_SPECS } from "../core/aircraft-specs";
import type { AircraftSpec } from "../core/types";
import { isLight } from "./aircraft-profile";
import { gliderCoach } from "./coach-glider";
import type { GliderView } from "./glider-flight";
import { emergencyCoach, type EmergencyView } from "./coach-emergency";
import { transportMessage, transportWarning } from "./coach-transport";
import { headingDifference } from "./runway";

export type CoachPhase =
    | "engineStart"
    | "taxi"
    | "lineUp"
    | "takeoffRoll"
    | "climb"
    | "crosswind"
    | "downwind"
    | "base"
    | "final"
    | "flare"
    | "rollout"
    | "cruise";

export type CoachPlan =
    | "takeoff"
    | "pattern"
    | "approach"
    | "coldStart"
    | "free"
    | "transfer"
    | "autopilotPattern"
    | "autoland";

export interface CoachInput {
    indicatedAirspeed: number;
    /** Feet between the wheels and the ground. */
    heightFeet: number;
    /** Feet above the target runway. */
    fieldHeightFeet: number;
    verticalSpeed: number;
    bank: number;
    heading: number;
    onGround: boolean;
    engineRunning: boolean;
    revolutionsPerMinute: number;
    stallWarning: number;
    fuelTotal: number;
    flapAngle: number;
    throttle: number;
    mixture: number;
    parkingBrake: boolean;
    battery: boolean;
    /** Alternator and avionics switches are both on. */
    electricsOn: boolean;
    groundSpeed: number;
    /** Metres, relative to the target runway end. */
    along: number;
    cross: number;
    runwayHeading: number;
    runwayLength: number;
    runwayWidth: number;
    patternSide: 1 | -1;
    /** Nautical miles and degrees to the target threshold. */
    distance: number;
    bearing: number;
    /** The following are only read for aircraft other than the Cessna. */
    pitch?: number;
    mach?: number;
    flapLever?: number;
    gearDown?: boolean;
    spoilersArmed?: boolean;
    speedBrake?: number;
    reverseThrust?: number;
    autopilot?: boolean;
    approachArmed?: boolean;
    targetSpeed?: number;
    emergency?: EmergencyView;
    glider?: GliderView;
}

export interface CoachOutput {
    phase: CoachPhase;
    message: string;
    warning: string;
}

export const pad = (heading: number) =>
    String(Math.round((heading + 360) % 360) || 360).padStart(3, "0");

export function warningFor(input: CoachInput): string {
    const airborne = !input.onGround;
    const powered = input.engineRunning;
    if (airborne && input.stallWarning > 0.25) {
        return powered ? "失速警告：松杆推头，油门加满" : "失速警告：松杆推头";
    }
    if (airborne && input.heightFeet < 500 && input.verticalSpeed < -1000) {
        return powered ? "下沉率过大：加油门，带杆" : "下沉太快：轻轻带杆";
    }
    if (airborne && Math.abs(input.bank) > 45) return "坡度过大：改平机翼";
    if (input.indicatedAirspeed > 140) return "超速：收油门，缓缓拉起";
    if (input.flapAngle > 11 && input.indicatedAirspeed > 87) return "襟翼超速：减速或收起襟翼";
    if (input.flapAngle > 1 && input.indicatedAirspeed > 112) return "襟翼超速：减速或收起襟翼";
    if (airborne && !input.engineRunning) return "发动机停车：保持 68 节滑翔，寻找迫降场";
    if (input.onGround && input.parkingBrake && input.throttle > 0.3) return "停机刹车还拉着";
    if (input.fuelTotal < 5) return "燃油不足：尽快落地";
    return "";
}

/** Heights in feet, distances in metres and nautical miles that separate the phases. */
export function phaseLimits(spec: AircraftSpec) {
    if (isLight(spec)) {
        return {
            flareHeight: 25,
            crosswindHeight: 500,
            downwindCross: 1100,
            baseAlong: -900,
            turnedBaseAlong: -300,
            finalHeight: 1500,
            directHeight: 1800,
            directDistance: 5,
        };
    }
    const finalMetres = spec.pattern.finalLength * 1852;
    return {
        flareHeight: spec.heights.flare + 10,
        crosswindHeight: spec.heights.pattern * 0.4,
        downwindCross: spec.pattern.downwindOffset * 1852 * 0.75,
        baseAlong: -finalMetres * 0.8,
        turnedBaseAlong: -finalMetres * 0.4,
        finalHeight: spec.heights.pattern + 600,
        directHeight: spec.heights.pattern + 1500,
        directDistance: spec.pattern.finalLength + 5,
    };
}

export class Coach {
    phase: CoachPhase = "lineUp";
    private flown = false;
    private plan: CoachPlan = "takeoff";
    private readonly limits: ReturnType<typeof phaseLimits>;

    constructor(private readonly spec: AircraftSpec = AIRCRAFT_SPECS.c172) {
        this.limits = phaseLimits(spec);
    }

    reset(plan: CoachPlan, inAir: boolean): void {
        this.plan = plan;
        this.flown = inAir;
        const approaching = plan === "approach";
        this.phase = inAir ? (approaching ? "final" : "cruise") : "lineUp";
    }

    update(input: CoachInput): CoachOutput {
        this.phase = input.onGround ? this.groundPhase(input) : this.airPhase(input);
        return emergencyCoach(this.spec, input, this.routine(input));
    }

    private routine(input: CoachInput): CoachOutput {
        if (input.glider) return gliderCoach(input, this.phase);
        if (isLight(this.spec)) {
            return { phase: this.phase, message: this.message(input), warning: warningFor(input) };
        }
        return {
            phase: this.phase,
            message: transportMessage(this.spec, this.plan, this.phase, input, this.flown),
            warning: transportWarning(this.spec, input),
        };
    }

    private groundPhase(input: CoachInput): CoachPhase {
        const rolling = this.flown || this.phase === "rollout" || this.phase === "flare";
        if (rolling) {
            // A touch-and-go or a stopped aircraft that powers up again starts a new departure.
            if (input.throttle > 0.8 && input.indicatedAirspeed > 20) return "takeoffRoll";
            if (input.groundSpeed > 3) {
                this.flown = true;
                return "rollout";
            }
            this.flown = true;
            return input.engineRunning ? "rollout" : "engineStart";
        }
        if (!input.engineRunning) return "engineStart";
        const onRunway =
            Math.abs(input.cross) < input.runwayWidth / 2 &&
            input.along > -30 &&
            input.along < input.runwayLength + 30;
        const aligned = Math.abs(headingDifference(input.heading, input.runwayHeading)) < 20;
        if (onRunway && aligned) {
            return input.throttle > 0.5 || input.groundSpeed > 20 ? "takeoffRoll" : "lineUp";
        }
        // Taking off from the other end or away from the runway is still a take-off roll.
        if (input.throttle > 0.8 && input.groundSpeed > 25) return "takeoffRoll";
        return "taxi";
    }

    private airPhase(input: CoachInput): CoachPhase {
        const departing = !this.flown;
        if (input.heightFeet < 8 && departing) return "takeoffRoll";
        this.flown = true;
        const current = this.phase;
        const goingAround = input.throttle > 0.8 && input.verticalSpeed > 100;
        if (current === "takeoffRoll" || current === "lineUp" || current === "taxi") return "climb";
        if (current === "rollout") return goingAround ? "climb" : "flare";
        if ((current === "final" || current === "flare") && goingAround) return "climb";

        const relative = headingDifference(input.runwayHeading, input.heading);
        const lined =
            Math.abs(relative) < 30 &&
            input.along < 200 &&
            Math.abs(input.cross) < 150 + Math.abs(input.along) * 0.2;
        if (current === "final" || current === "flare") {
            if (input.heightFeet < this.limits.flareHeight && input.along > -200) return "flare";
            if (input.along > input.runwayLength) return "climb";
            return "final";
        }
        const limits = this.limits;
        if (this.plan === "free" || this.plan === "transfer") {
            const near = input.distance < limits.directDistance;
            return lined && near && input.fieldHeightFeet < limits.directHeight
                ? "final"
                : "cruise";
        }
        if (this.plan === "approach" || this.plan === "autoland") return lined ? "final" : "cruise";
        switch (current) {
            case "climb":
                return input.fieldHeightFeet > limits.crosswindHeight ? "crosswind" : "climb";
            case "crosswind":
                return Math.abs(relative) > 140 || Math.abs(input.cross) > limits.downwindCross
                    ? "downwind"
                    : "crosswind";
            case "downwind":
                return input.along < limits.baseAlong && Math.abs(relative) > 100
                    ? "base"
                    : turnedBase();
            case "base":
                return lined ? "final" : "base";
            default:
                return lined && input.fieldHeightFeet < limits.finalHeight ? "final" : current;
        }

        function turnedBase(): CoachPhase {
            const onBase =
                input.along < limits.turnedBaseAlong && Math.abs(Math.abs(relative) - 90) < 35;
            return onBase ? "base" : "downwind";
        }
    }

    private message(input: CoachInput): string {
        const side = input.patternSide > 0 ? "右" : "左";
        const speed = input.indicatedAirspeed;
        const heading = input.runwayHeading;
        const turn = input.patternSide * 90;
        switch (this.phase) {
            case "engineStart":
                if (this.flown) return "飞行结束。按退格键再来一次";
                if (!input.battery) return "用鼠标点开主电池开关（或按 K）";
                if (input.mixture < 0.9) return "混合比推到全富油：按住 . 键";
                if (input.throttle < 0.05 || input.throttle > 0.3) return "油门开一点点：按 ↑ 或 ↓";
                return "按住 I 键启动发动机";
            case "taxi":
                if (!input.electricsOn && input.groundSpeed < 3) {
                    return "点开发电机（ALT）和航电（AVIONICS）开关，地图和电台才会亮";
                }
                if (input.groundSpeed > 18) return "滑行太快：收油门，按空格点刹车";
                return "松开停机刹车（B），小油门滑向跑道，Q / E 转向，速度不超过 15 节";
            case "lineUp":
                if (input.parkingBrake) return "按 B 松开停机刹车，然后按住 ↑ 把油门加满";
                return "油门加满，用 Q / E 保持跑道中线";
            case "takeoffRoll":
                return speed < 52 ? "保持中线，55 节抬轮" : "抬轮：轻按 S，机头略高于地平线";
            case "climb":
                return `保持 74 节爬升，航向 ${pad(heading)}`;
            case "crosswind":
                return `一边转二边：向${side}转到航向 ${pad(heading + turn)}，爬到 1000 英尺`;
            case "downwind":
                return `三边：航向 ${pad(heading + 180)}，高度 1000 英尺，速度 90 节；过跑道头后放 10 度襟翼`;
            case "base":
                return `四边：向${side}转，航向 ${pad(heading - turn)}，减到 70 节，襟翼 20 度`;
            case "final": {
                const unstable =
                    input.heightFeet < 200 &&
                    input.heightFeet > 40 &&
                    (speed > 80 ||
                        speed < 55 ||
                        input.verticalSpeed < -900 ||
                        Math.abs(input.bank) > 20 ||
                        Math.abs(input.cross) > input.runwayWidth);
                if (unstable) return "进近不稳定，复飞：油门加满，带杆，襟翼收到 20 度";
                const target = input.flapAngle > 15 ? 65 : 70;
                const lateral =
                    Math.abs(input.cross) < 8 ? "" : input.cross > 0 ? "，向左修正" : "，向右修正";
                const flaps = input.flapAngle < 25 ? "，襟翼放到 30 度" : "";
                return `五边：速度 ${target} 节${flaps}${lateral}`;
            }
            case "flare":
                return "拉平：收油门，慢慢带杆，眼看跑道远端";
            case "rollout":
                if (input.groundSpeed < 3) return "落地完成。按退格键再来一次";
                return "保持中线，收油门，按住空格刹车";
            case "cruise":
                return `飞向目标跑道：航向 ${pad(input.bearing)}，距离 ${input.distance.toFixed(1)} 海里`;
        }
    }
}
