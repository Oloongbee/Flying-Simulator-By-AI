/** Game-side handling of the autopilot keys. */
import type { Autoflight } from "../autoflight/autoflight";
import type { AircraftState, AutoflightCommand, AutoflightState } from "../core/types";

/**
 * Autopilot and autothrottle are switched together. Returns whether anything changed; when the
 * autopilot refuses to engage, the autothrottle stays off too.
 */
export function engageAutomation(
    autoflight: Autoflight,
    aircraft: AircraftState,
    engage: boolean
): boolean {
    const state = autoflight.state;
    const before = state.autopilot;
    if (state.autopilot !== engage) autoflight.command({ kind: "toggleAutopilot" }, aircraft);
    if (engage && !state.autopilot) return false;
    if (state.autothrottle !== engage) {
        autoflight.command({ kind: "toggleAutothrottle" }, aircraft);
    }
    return state.autopilot !== before;
}

export function autopilotAdjustment(code: string, fast: boolean): AutoflightCommand | null {
    const sign = code === "BracketLeft" || code === "Minus" || code === "Semicolon" ? -1 : 1;
    if (code === "BracketLeft" || code === "BracketRight") {
        return { kind: "changeHeading", delta: sign * (fast ? 5 : 1) };
    }
    if (code === "Minus" || code === "Equal") {
        return { kind: "changeAltitude", delta: sign * (fast ? 500 : 100) };
    }
    if (code === "Semicolon" || code === "Quote") {
        return { kind: "changeSpeed", delta: sign * (fast ? 5 : 1) };
    }
    return null;
}

const threeDigits = (value: number) => String(Math.round(value) % 360 || 360).padStart(3, "0");

/** One line for the HUD; empty while nothing is engaged or armed. */
export function autoflightLine(state: AutoflightState, goingAround = false): string {
    const lateral = { off: "", heading: "航向", localizer: "航道", rollout: "滑跑对中" };
    const vertical = {
        off: "",
        altitude: "高度",
        verticalSpeed: "升降速度",
        glideSlope: "下滑道",
        flare: "拉平",
    };
    const modes = [lateral[state.lateralMode], vertical[state.verticalMode]].filter(Boolean);
    return [
        goingAround ? "复飞" : "",
        `自动驾驶 ${state.autopilot ? "接通" : "断开"}`,
        `自动油门 ${state.autothrottle ? "接通" : "断开"}`,
        ...modes,
        state.approachArmed ? "进近预位" : "",
        `目标 航向 ${threeDigits(state.targetHeading)}`,
        `${Math.round(state.targetAltitude)} 英尺`,
        `${Math.round(state.targetSpeed)} 节`,
    ]
        .filter(Boolean)
        .join("　");
}
