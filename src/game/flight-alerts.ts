/** One-off events during a flight: autopilot disconnect and height callouts. */
import type { GameAudio } from "../audio/audio";
import { CalloutTracker } from "../audio/callouts";
import type { Hud } from "../ui/hud";
import { isLight } from "./aircraft-profile";
import { FEET_PER_METRE } from "./runway";
import type { Session } from "./session";

export class FlightAlerts {
    private readonly callouts = new CalloutTracker();
    private autopilot = false;
    private failed = 0;

    reset(session: Session): void {
        this.callouts.reset(session.state.heightAboveGround * FEET_PER_METRE);
        this.autopilot = session.autoflight.state.autopilot;
        this.failed = 0;
    }

    update(session: Session, audio: GameAudio, hud: Hud, voice: boolean): void {
        const engaged = session.autoflight.state.autopilot;
        if (this.autopilot && !engaged) {
            audio.autopilotDisconnect();
            hud.showHint("自动驾驶已断开", 4);
        }
        this.autopilot = engaged;
        const { engines } = session.state;
        const failed = engines.filter((engine) => engine.failed).length;
        if (failed > this.failed) {
            audio.autopilotDisconnect();
            const number = engines.findIndex((engine) => engine.failed) + 1;
            hud.showHint(isLight(session.spec) ? "发动机停车" : `${number} 号发动机停车`, 5);
        }
        this.failed = failed;
        if (isLight(session.spec) || session.glider) return;
        const { state, controls } = session;
        const callout = this.callouts.update(
            state.heightAboveGround * FEET_PER_METRE,
            state.verticalSpeed,
            controls.throttle
        );
        if (!callout) return;
        hud.showHint(callout.text, 2);
        audio.callout(callout, voice);
    }
}
