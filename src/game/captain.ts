/** Takes the captain out of the seat and back, and runs the walk through the cabin. */
import { Vector3 } from "three";
import type { ViewMode } from "../core/types";
import type { KeySource } from "../input/pilot";
import type { CameraRig } from "./camera";
import { CabinWalker, returnCall, stayReason, turnStep, type Unattended } from "./cabin-walk";
import type { FlightScene } from "./scene";
import type { Session } from "./session";

export class Captain {
    private walker: CabinWalker | null = null;
    private readonly eye = new Vector3();

    constructor(
        private readonly scene: FlightScene,
        private readonly rig: CameraRig
    ) {}

    get walking(): boolean {
        return this.walker !== null;
    }

    /** Eye point in the body frame, seated or on foot. */
    get eyePosition(): Vector3 {
        const { walker } = this;
        if (!walker) return this.scene.cockpit.eyePosition;
        return this.eye.set(walker.position.x, walker.eyeHeight, walker.position.z);
    }

    /** Leaves the seat; returns the reason when that is not possible. */
    standUp(session: Session): string | null {
        const { cabin } = this.scene.cockpit;
        if (!cabin) return "目前只有空客 A320 的客舱可以走动";
        const reason = stayReason(this.flight(session));
        if (reason) return reason;
        this.walker = new CabinWalker(cabin);
        this.scene.setWalker(this.walker.position);
        return null;
    }

    /** Called for every change of view: any view but the cabin puts the captain back. */
    viewChanged(view: ViewMode): void {
        if (view === "cabin" || !this.walker) return;
        this.walker = null;
        this.scene.setWalker(null);
    }

    get nearSeat(): boolean {
        return this.walker?.atSeat ?? false;
    }

    tick(delta: number, keys: KeySource): void {
        if (!this.walker) return;
        this.rig.turnHead(turnStep(delta, keys));
        this.walker.update(delta, keys, this.rig.heading);
        this.scene.setWalker(this.walker.position);
    }

    /** Replaces the flying advice while nobody is at the controls. */
    coaching(session: Session): { message: string; warning: string } {
        const { walker } = this;
        if (!walker) return session.coaching;
        const back = walker.atSeat ? "按 E 坐回驾驶座" : "按 5 直接回驾驶座";
        const message = `${walker.placeName}　W S A D 走动，拖动鼠标或按 ← → 转身，${back}`;
        return { message, warning: returnCall(this.flight(session)) || session.coaching.warning };
    }

    private flight(session: Session): Unattended {
        const { state, controls, autoflight } = session;
        return {
            state,
            autopilot: autoflight.state.autopilot,
            parkingBrake: controls.parkingBrake,
            engineFailed: state.engines.some((engine) => engine.failed),
        };
    }
}
