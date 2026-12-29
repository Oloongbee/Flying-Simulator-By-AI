/** Watches the three figures of the aerobatics scenario and produces its result card. */
import { Vector3 } from "three";
import type { AircraftState } from "../core/types";
import type { Report } from "./reports";
import { FEET_PER_METRE } from "./runway";

export type Figure = "loop" | "roll" | "immelmann" | "splitS";

const DEGREES = Math.PI / 180;
const NAMES: Record<Figure, string> = {
    loop: "筋斗",
    roll: "副翼横滚",
    immelmann: "殷麦曼翻转",
    splitS: "半滚倒转",
};
const GOALS: Figure[][] = [["loop"], ["roll"], ["immelmann", "splitS"]];

/** Follows the body rotation from one level, quiet moment to the next. */
export class Aerobatics {
    readonly done: Figure[] = [];
    highestLoad = 1;
    /** Feet above ground. */
    lowestHeight = Infinity;
    private startAltitude: number | null = null;
    /** After the loop and the roll; the third figure changes height by design. */
    private levelAltitude: number | null = null;
    private readonly up = new Vector3();
    private readonly forward = new Vector3();
    private readonly entry = new Vector3();
    private entryAltitude = 0;
    private pitched = 0;
    private rolled = 0;
    private inverted = false;
    private previousTime: number | null = null;
    private finished = false;
    private praise = "";
    private praiseUntil = 0;

    /** Returns the result card once, after the third figure. */
    update(state: AircraftState): Report | null {
        const delta = this.previousTime === null ? 0 : state.time - this.previousTime;
        this.previousTime = state.time;
        this.startAltitude ??= state.altitude;
        this.highestLoad = Math.max(this.highestLoad, state.loadFactor);
        this.lowestHeight = Math.min(this.lowestHeight, state.heightAboveGround * FEET_PER_METRE);
        this.up.set(0, 1, 0).applyQuaternion(state.orientation);
        this.forward.set(0, 0, -1).applyQuaternion(state.orientation);
        const pitchRate = state.angularVelocity.x / DEGREES;
        const rollRate = -state.angularVelocity.z / DEGREES;
        const level = this.up.y > 0.85 && Math.abs(this.forward.y) < 0.35;
        const quiet = Math.abs(pitchRate) < 4 && Math.abs(rollRate) < 8;
        this.pitched += pitchRate * delta;
        this.rolled += rollRate * delta;
        this.inverted ||= this.up.y < -0.7;
        const figure = level ? this.recognise(state) : null;
        if (figure) {
            this.accept(figure, state.time);
            if (this.done.length === 2) this.levelAltitude = state.altitude;
        }
        if (figure || (level && quiet)) this.restart(state);
        if (this.finished || this.done.length < GOALS.length || !level) return null;
        this.finished = true;
        return this.card(state);
    }

    private recognise(state: AircraftState): Figure | null {
        const goal = GOALS[this.done.length];
        if (!goal) return null;
        const along =
            (this.forward.x * this.entry.x + this.forward.z * this.entry.z) /
            Math.max(0.1, Math.hypot(this.forward.x, this.forward.z));
        const gained = (state.altitude - this.entryAltitude) * FEET_PER_METRE;
        const rolled = Math.abs(this.rolled);
        const match = (figure: Figure) => goal.includes(figure);
        if (match("loop") && this.pitched > 300 && this.inverted && along > 0.7) return "loop";
        if (match("roll") && rolled > 320 && Math.abs(this.pitched) < 120 && along > 0.5) {
            return "roll";
        }
        const turned = this.inverted && along < -0.7 && rolled > 130 && this.pitched > 130;
        if (turned && match("immelmann") && gained > 600) return "immelmann";
        if (turned && match("splitS") && gained < -600) return "splitS";
        return null;
    }

    private accept(figure: Figure, time: number): void {
        this.done.push(figure);
        this.praise = `${NAMES[figure]}完成。`;
        this.praiseUntil = time + 4;
    }

    private restart(state: AircraftState): void {
        const length = Math.max(0.1, Math.hypot(this.forward.x, this.forward.z));
        this.entry.set(this.forward.x / length, 0, this.forward.z / length);
        this.entryAltitude = state.altitude;
        this.pitched = this.rolled = 0;
        this.inverted = false;
    }

    /** The coach line for the figure in hand. */
    message(state: AircraftState): string {
        const lead = state.time < this.praiseUntil ? this.praise : "";
        const speed = state.indicatedAirspeed;
        const height = state.heightAboveGround * FEET_PER_METRE;
        const feet = state.altitude * FEET_PER_METRE;
        if (this.finished) return `${lead}三个动作都完成了。按退格键再来一次`;
        const upright = this.up.y > 0.85 && Math.abs(this.forward.y) < 0.35;
        if (upright && height < 4000) return `${lead}高度太低：按住 S 爬到 8000 英尺以上再做`;
        switch (this.done.length) {
            case 0:
                if (upright && speed < 400) return `筋斗：先平飞加速到 450 节（按住 ↑ 开加力）`;
                return `${lead}筋斗：速度 450 节，油门加满开加力，机翼放平，一直按住 S（约 5～8 g），倒飞时别松，改出到平飞再松杆`;
            case 1:
                if (upright && speed < 300) return `${lead}横滚：先加速到 350 节以上`;
                return `${lead}副翼横滚：速度 350 节以上，先轻点 S 让机头抬高约 10 度，再按住 D 滚一整圈，快改平时松开`;
            case 2:
                if (this.inverted && this.up.y < -0.5) {
                    return "现在倒飞：按住 A 或 D 滚半圈改平（半滚倒转则按住 S 向下拉）";
                }
                // Not tied to the exact bank, or the advice flips while the pilot levels off.
                if (speed > 400 || this.forward.y > 0.35) {
                    return `${lead}殷麦曼：450 节按住 S 拉半个筋斗，倒飞时松杆，再按 D 滚半圈改平`;
                }
                return `${lead}半滚倒转：高度 ${Math.round(feet / 1000) * 1000} 英尺、速度约 250 节时按 D 滚到倒飞，再按住 S 向下拉到平飞（要掉约 4000 英尺）`;
            default:
                return `${lead}改平飞机，查看成绩`;
        }
    }

    private card(state: AircraftState): Report {
        const reached = this.levelAltitude ?? state.altitude;
        const change = (reached - (this.startAltitude ?? reached)) * FEET_PER_METRE;
        const over = Math.max(0, Math.abs(change) - 1000) / 200;
        const low = Math.max(0, 3000 - this.lowestHeight) / 100;
        const score = Math.round(Math.max(0, 100 - Math.min(40, over) - Math.min(40, low)));
        const grade =
            score >= 90 ? "优秀" : score >= 75 ? "良好" : score >= 60 ? "合格" : "需要练习";
        const sign = change >= 0 ? "高" : "低";
        let advice = "三个动作干净利落，高度控制得很好。";
        if (low > 0) advice = "最低高度偏低：做向下的动作前先确认高度足够。";
        else if (over > 0) advice = "筋斗和横滚后的高度和开始相差较大：改出时注意回到原来的高度。";
        return {
            title: "特技飞行成绩",
            grade,
            score,
            rows: [
                ["完成动作", this.done.map((figure) => NAMES[figure]).join("、")],
                ["最大过载", `${this.highestLoad.toFixed(1)} g`],
                ["最低离地高度", `${Math.round(this.lowestHeight)} 英尺`],
                ["前两个动作后的高度偏差", `${sign} ${Math.abs(Math.round(change))} 英尺`],
            ],
            advice,
        };
    }
}
