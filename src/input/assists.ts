/** Pilot aids. They only change control inputs, never the physics. */
import type { AircraftState, ControlInputs } from "../core/types";
import { clamp } from "./shaping";

export interface AssistContext {
    difficulty: "beginner" | "standard" | "realistic";
    pitchKeys: boolean;
    rollKeys: boolean;
    pedalKeys: boolean;
    runwayHeading: number;
    /** False when the aircraft's own flight computers coordinate the turn. */
    coordinate?: boolean;
    /** False when attitude hold would fight the flight computers or the autopilot. */
    hold?: boolean;
}

export class Assists {
    private heldPitch: number | null = null;
    private heldBank: number | null = null;
    private integral = 0;

    reset(): void {
        this.heldPitch = null;
        this.heldBank = null;
        this.integral = 0;
    }

    apply(
        controls: ControlInputs,
        state: AircraftState,
        context: AssistContext,
        delta: number
    ): void {
        if (context.difficulty === "realistic") return;
        if (!context.pedalKeys && context.coordinate !== false)
            this.coordinate(controls, state, context.runwayHeading);
        if (context.difficulty !== "beginner") return;
        if (context.hold === false) this.reset();
        else this.hold(controls, state, context, delta);
    }

    private coordinate(controls: ControlInputs, state: AircraftState, runwayHeading: number) {
        // Body yaw rate to the right is -y.
        const yawRate = -state.angularVelocity.y;
        if (state.onGround) {
            const error = ((((runwayHeading - state.heading) % 360) + 540) % 360) - 180;
            const takingOff = controls.throttle > 0.6 && Math.abs(error) < 30;
            if (takingOff) {
                controls.rudder = clamp(controls.rudder + error * 0.06 - yawRate * 1.5, -1, 1);
            }
            return;
        }
        // Ball pushed right (positive) asks for right rudder.
        const turning = Math.sin((state.bank * Math.PI) / 180) * 0.18;
        const correction = state.lateralAcceleration * 3 - (yawRate - turning) * 0.6;
        controls.rudder = clamp(controls.rudder + correction, -1, 1);
    }

    private hold(
        controls: ControlInputs,
        state: AircraftState,
        context: AssistContext,
        delta: number
    ) {
        if (state.onGround || state.stalled) {
            this.reset();
            return;
        }
        if (context.pitchKeys) {
            this.heldPitch = null;
            this.integral = 0;
        } else {
            this.heldPitch ??= clamp(state.pitch, -10, 12);
            const error = this.heldPitch - state.pitch;
            const pitchRate = (state.angularVelocity.x * 180) / Math.PI;
            this.integral = clamp(this.integral + error * delta * 0.03, -0.5, 0.5);
            const command = error * 0.06 - pitchRate * 0.04 + this.integral;
            controls.elevator = clamp(controls.elevator + command, -1, 1);
        }
        if (context.rollKeys) {
            this.heldBank = null;
        } else {
            this.heldBank ??= Math.abs(state.bank) < 5 ? 0 : clamp(state.bank, -30, 30);
            const rollRate = (-state.angularVelocity.z * 180) / Math.PI;
            const command = (this.heldBank - state.bank) * 0.035 - rollRate * 0.02;
            controls.aileron = clamp(controls.aileron + command, -1, 1);
        }
    }
}
