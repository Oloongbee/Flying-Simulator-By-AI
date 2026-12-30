/** Takes the captain out of the seat and back, and runs the walk through the cabin. */
import { Vector3 } from "three";
import type { SoundPlace, ViewMode } from "../core/types";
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
        return this.eye.set(walker.eye.x, walker.eye.y, walker.eye.z);
    }

    /** What the cabin sounds like at the captain's place. */
    get soundPlace(): SoundPlace | null {
        const { cabin } = this.scene.cockpit;
        if (!this.walker || !cabin) return null;
        const { eye, position } = this.walker;
        return cabin.soundAt({ x: eye.x, y: position.y, z: eye.z });
    }

    /** Leaves the seat; returns the reason when that is not possible. */
    standUp(session: Session): string | null {
        const { cabin } = this.scene.cockpit;
        if (!cabin) return "只有空客 A320、A380 和波音 747 的客舱可以走动";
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

    /**
     * E: gets up from a passenger seat or sits down in the one in view.
     * Returns true when the captain is back at the pilots' seats and wants to fly.
     */
    useSeat(): boolean {
        const { walker, rig } = this;
        if (!walker) return false;
        if (walker.atSeat) return true;
        if (walker.seat) {
            walker.getUp();
            return false;
        }
        const seat = walker.seatInView(rig.gaze);
        if (seat) {
            walker.sitDown(seat);
            rig.faceForward();
        }
        return false;
    }

    /** X: crouches or stands up again; does nothing in a seat. */
    toggleCrouch(): void {
        const { walker } = this;
        if (walker && !walker.seat) walker.crouched = !walker.crouched;
    }

    tick(delta: number, keys: KeySource): void {
        if (!this.walker) return;
        this.rig.turnHead(turnStep(delta, keys));
        this.walker.update(delta, keys, this.rig.gaze.yaw);
        this.scene.setWalker(this.walker.position);
    }

    /** Replaces the flying advice while nobody is at the controls. */
    coaching(session: Session): { message: string; warning: string } {
        const { walker } = this;
        if (!walker) return session.coaching;
        const message = `${walker.placeName}　${this.advice(walker)}，按 5 回去驾驶`;
        return { message, warning: returnCall(this.flight(session)) || session.coaching.warning };
    }

    private advice(walker: CabinWalker): string {
        if (walker.seat) return "拖动鼠标或按 ← → 看四周，按 E 站起来";
        if (walker.atSeat) return "按 E 坐回驾驶座，W S A D 走动，← → 转身";
        const seat = walker.seatInView(this.rig.gaze);
        const pose = walker.crouched ? "X 站起" : "X 蹲下";
        const sit = seat ? `，按 E 坐到 ${seat.label}` : "";
        return `W S A D 走动，← → 转身，${pose}${sit}`;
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
