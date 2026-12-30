/** Runs the flight faster than real time while the autopilot has nothing difficult to do. */
import { FEET_PER_METRE, KNOTS_PER_METRE_PER_SECOND } from "./runway";
import type { Session } from "./session";

export const PACES = [1, 2, 4, 8];
const LOWEST_FEET = 1500;
/** Seconds of flight before the final approach at which normal time returns. */
const NOTICE = 45;
/** Milliseconds of computing allowed for one sixtieth of a second on the screen. */
const BUDGET = 8;

type WarpFlight = Pick<Session, "state" | "autoflight" | "route" | "spec">;

/** Why the flight has to run at normal speed, or an empty string. */
export function warpRefusal({ state, autoflight, route, spec }: WarpFlight): string {
    if (state.crashed) return "现在不能加速";
    if (!spec.autoflight) return "这架飞机没有自动驾驶，不能加速";
    const { autopilot, approachArmed, lateralMode } = autoflight.state;
    if (state.onGround || !autopilot) return "起飞后按 Z 接通自动驾驶，才能加速";
    if (state.engines.some((engine) => engine.failed)) return "发动机停车，恢复正常速度";
    const settling = approachArmed || lateralMode === "localizer" || autoflight.goingAround;
    const speed = state.groundSpeed / KNOTS_PER_METRE_PER_SECOND;
    const arriving = route.following && !!route.route?.target;
    if (settling || (arriving && (route.tracker?.toEntry ?? 0) < speed * NOTICE)) {
        return "快到机场了，按正常速度飞";
    }
    if (state.heightAboveGround * FEET_PER_METRE < LOWEST_FEET) {
        return `离地 ${LOWEST_FEET} 英尺以上才能加速`;
    }
    return "";
}

export class TimeWarp {
    /** What the player asked for. */
    private chosen = 1;
    /** Smoothed milliseconds for one step of the flight. */
    private cost = 0;

    /** Steps of the flight per step of real time, as far as the computer keeps up. */
    get pace(): number {
        if (this.chosen === 1 || this.cost === 0) return this.chosen;
        return Math.max(1, Math.min(this.chosen, Math.floor(BUDGET / this.cost)));
    }

    /** Shown on the screen; empty at normal speed. */
    get label(): string {
        if (this.chosen === 1) return "";
        const limited = this.pace < this.chosen ? "，电脑只能跟上这么快" : "";
        return `${this.pace} 倍速${limited}（按 6 换挡）`;
    }

    reset(): void {
        this.chosen = 1;
    }

    /** Next pace, back to normal after the fastest one; returns a message for the player. */
    next(flight: WarpFlight): string {
        const refusal = warpRefusal(flight);
        if (refusal) return refusal;
        this.chosen = PACES[(PACES.indexOf(this.chosen) + 1) % PACES.length];
        return this.chosen === 1 ? "正常速度" : `${this.chosen} 倍速`;
    }

    /** Returns to normal speed when the flight needs it; the reason, or an empty string. */
    check(flight: WarpFlight): string {
        if (this.chosen === 1) return "";
        const refusal = warpRefusal(flight);
        if (refusal) this.chosen = 1;
        return refusal;
    }

    /** `milliseconds` were spent on this many steps of the flight. */
    measure(milliseconds: number, steps: number): void {
        if (steps === 0) return;
        const each = milliseconds / steps;
        this.cost += (each - this.cost) * 0.05;
    }
}
