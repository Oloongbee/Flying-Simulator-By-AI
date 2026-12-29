/** Flight keys that act once per press. Returns a short message when there is one to show. */
import type { AircraftSpec } from "../core/types";
import { detentAt, isLight } from "./aircraft-profile";
import type { Session } from "./session";

export interface KeyResult {
    /** Play the switch click. */
    click: boolean;
    message?: string;
}

const done = (message?: string): KeyResult => ({ click: true, message });
const refused = (message: string): KeyResult => ({ click: false, message });

function flapMessage(spec: AircraftSpec, degrees: number): string | undefined {
    if (isLight(spec)) return undefined;
    const { label, maximumSpeed } = detentAt(spec, degrees);
    return maximumSpeed ? `襟翼 ${label}（限速 ${maximumSpeed} 节）` : `襟翼 ${label}`;
}

/** A glider has no engine, flaps, gear or autopilot: their keys stay quiet. */
function gliderKey(session: Session, code: string): KeyResult {
    const { pilot } = session;
    switch (code) {
        case "Enter": {
            const message = session.pressLaunch();
            return message ? done(message) : { click: false };
        }
        case "KeyU":
        case "KeyF":
        case "KeyR": {
            const step = code === "KeyR" ? -1 : 1;
            return done(pilot.stepAirBrake(step, code === "KeyU"));
        }
        case "KeyL":
            pilot.apply({ kind: "toggleSwitch", name: "landingLight" });
            return done();
        default:
            return { click: false };
    }
}

export function pressFlightKey(session: Session, code: string): KeyResult | null {
    const { pilot, spec } = session;
    if (session.glider) return gliderKey(session, code);
    switch (code) {
        case "KeyF":
        case "KeyR":
            pilot.stepFlaps(code === "KeyF" ? 1 : -1);
            return done(flapMessage(spec, pilot.controls.flapLever));
        case "KeyB":
            pilot.apply({ kind: "toggleParkingBrake" });
            return done();
        case "KeyL":
            pilot.apply({ kind: "toggleSwitch", name: "landingLight" });
            return done();
        case "KeyK": {
            const { switches } = pilot.controls;
            const powered = !switches.battery;
            // The generator and avionics switches of the larger aircraft are overhead, out of sight.
            const names = isLight(spec)
                ? (["battery"] as const)
                : (["battery", "alternator", "avionics"] as const);
            for (const name of names) {
                if (switches[name] !== powered) pilot.apply({ kind: "toggleSwitch", name });
            }
            return done(isLight(spec) ? undefined : powered ? "电源全部接通" : "电源全部断开");
        }
        case "KeyJ": {
            if (!session.gearMayMove()) return { click: false };
            pilot.toggleGear();
            return done(pilot.controls.gearDown ? "起落架放下" : "起落架收起");
        }
        case "KeyU":
            if (!spec.speedBrake) return refused("这架飞机没有减速板");
            return done(pilot.cycleSpeedBrake(session.state.onGround));
        case "KeyY":
            if (!spec.reverseThrust) return refused("这架飞机没有反推");
            return session.state.onGround ? null : refused("反推只能在地面使用");
        case "KeyZ": {
            if (!spec.autoflight) return refused("这架飞机没有自动驾驶");
            if (!session.toggleAutopilot()) return refused("离地 100 英尺以上才能接通自动驾驶");
            const engaged = session.autoflight.state.autopilot;
            return done(engaged ? "自动驾驶和自动油门接通" : undefined);
        }
        case "KeyX": {
            if (!spec.autoflight) return refused("这架飞机没有自动驾驶");
            const { state } = session.autoflight;
            if (!state.autopilot && !state.approachArmed) {
                return refused("先按 Z 接通自动驾驶，再预位进近");
            }
            session.command({ kind: "armApproach" });
            const { approachArmed, lateralMode } = state;
            const active = approachArmed || lateralMode === "localizer";
            return done(active ? "进近预位" : undefined);
        }
        case "BracketLeft":
        case "BracketRight":
        case "Minus":
        case "Equal":
        case "Semicolon":
        case "Quote":
            // The repeat timer in the session sends the change.
            return spec.autoflight ? null : refused("这架飞机没有自动驾驶");
        case "KeyO":
            return session.goAround();
        default:
            return null;
    }
}
