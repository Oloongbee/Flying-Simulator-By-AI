/** Flight mode annunciations derived from the autoflight state. */
import type { AutoflightState, CockpitUpdate } from "../../core/types";
import { intText } from "./kit";

export function thrustMode(update: CockpitUpdate): string {
    if (!update.autoflight.autothrottle) return "";
    return update.autoflight.verticalMode === "flare" ? "IDLE" : "SPEED";
}

const verticalSpeedLabels = new Map<number, string>();

export function verticalMode(autoflight: AutoflightState, boeing: boolean): string {
    switch (autoflight.verticalMode) {
        case "altitude":
            return "ALT";
        case "verticalSpeed": {
            if (boeing) return "V/S";
            const target = Math.round(autoflight.targetVerticalSpeed);
            let label = verticalSpeedLabels.get(target);
            if (!label) {
                label = `V/S ${target >= 0 ? "+" : ""}${intText(target)}`;
                verticalSpeedLabels.set(target, label);
            }
            return label;
        }
        case "glideSlope":
            return "G/S";
        case "flare":
            return "FLARE";
        default:
            return "";
    }
}

export function lateralMode(autoflight: AutoflightState, boeing: boolean): string {
    switch (autoflight.lateralMode) {
        case "heading":
            return boeing ? "HDG HOLD" : "HDG";
        case "localizer":
            return "LOC";
        case "rollout":
            return boeing ? "ROLLOUT" : "ROLL OUT";
        default:
            return "";
    }
}

export const localizerArmed = (autoflight: AutoflightState): boolean =>
    autoflight.approachArmed &&
    autoflight.lateralMode !== "localizer" &&
    autoflight.lateralMode !== "rollout";

export const glideSlopeArmed = (autoflight: AutoflightState): boolean =>
    autoflight.approachArmed &&
    autoflight.verticalMode !== "glideSlope" &&
    autoflight.verticalMode !== "flare";
