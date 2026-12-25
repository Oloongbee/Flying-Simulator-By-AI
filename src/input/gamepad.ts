/** Gamepad API: standard-mapping pads and generic flight sticks with a throttle axis. */
import { applyDeadZone, applyExpo } from "./shaping";

export type PadCommand =
    | "flapsDown"
    | "flapsUp"
    | "parkingBrake"
    | "view"
    | "pause"
    | "gear"
    | "speedBrake"
    | "autopilot"
    | "approach";

export interface PadReading {
    connected: boolean;
    aileron: number;
    elevator: number;
    rudder: number;
    /** Absolute lever position, only while the throttle axis is being moved. */
    throttle: number | null;
    throttleRate: number;
    trimRate: number;
    brake: number;
    /** Reverse thrust while held. */
    reverse: boolean;
}

const STANDARD_COMMANDS: [number, PadCommand][] = [
    [1, "parkingBrake"],
    [2, "flapsUp"],
    [3, "flapsDown"],
    [8, "view"],
    [9, "pause"],
    [10, "gear"],
    [11, "autopilot"],
    [14, "speedBrake"],
    [15, "approach"],
];
const STICK_COMMANDS: [number, PadCommand][] = [
    [2, "flapsUp"],
    [3, "flapsDown"],
    [4, "view"],
    [5, "pause"],
    [1, "parkingBrake"],
    [6, "gear"],
    [7, "speedBrake"],
    [8, "autopilot"],
    [9, "approach"],
];

const shape = (value = 0) => applyExpo(applyDeadZone(value, 0.08), 0.35);

export class GamepadInput {
    onCommand: (command: PadCommand) => void = () => {};
    private readonly pressed: boolean[] = [];
    private lastThrottleAxis: number | null = null;
    private readonly reading: PadReading = {
        connected: false,
        aileron: 0,
        elevator: 0,
        rudder: 0,
        throttle: null,
        throttleRate: 0,
        trimRate: 0,
        brake: 0,
        reverse: false,
    };

    poll(): PadReading {
        const reading = this.reading;
        const pads = navigator.getGamepads?.() ?? [];
        let pad: Gamepad | null = null;
        for (let i = 0; i < pads.length && !pad; i++) pad = pads[i];
        reading.connected = pad !== null;
        reading.aileron = reading.elevator = reading.rudder = 0;
        reading.throttleRate = reading.trimRate = reading.brake = 0;
        reading.throttle = null;
        reading.reverse = false;
        if (!pad) return reading;
        const { axes, buttons } = pad;
        reading.aileron = shape(axes[0]);
        // Stick pulled back reads positive, which is nose up.
        reading.elevator = shape(axes[1]);
        const value = (index: number) => buttons[index]?.value ?? 0;
        if (pad.mapping === "standard") {
            reading.rudder = shape(axes[2]) || value(7) - value(6);
            reading.throttleRate = -shape(axes[3]) + value(12) - value(13);
            reading.trimRate = value(4) - value(5);
            reading.brake = value(0);
            // Both rudder triggers together cancel each other, so they can mean reverse.
            reading.reverse = value(6) > 0.6 && value(7) > 0.6;
        } else {
            reading.rudder = shape(axes[axes.length >= 6 ? 5 : 2]);
            const throttleAxis = axes[axes.length >= 7 ? 6 : axes.length >= 4 ? 3 : 2];
            if (throttleAxis !== undefined) {
                const moved =
                    this.lastThrottleAxis !== null &&
                    Math.abs(throttleAxis - this.lastThrottleAxis) > 0.01;
                if (moved) reading.throttle = (1 - throttleAxis) / 2;
                if (moved || this.lastThrottleAxis === null) this.lastThrottleAxis = throttleAxis;
            }
            reading.brake = value(0);
            reading.reverse = value(10) > 0.5;
        }
        const commands = pad.mapping === "standard" ? STANDARD_COMMANDS : STICK_COMMANDS;
        for (const [index, command] of commands) {
            const down = buttons[index]?.pressed ?? false;
            if (down && !this.pressed[index]) this.onCommand(command);
            this.pressed[index] = down;
        }
        return reading;
    }
}
