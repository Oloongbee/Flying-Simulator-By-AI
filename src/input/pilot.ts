/** Turns keyboard, mouse and gamepad into smoothed cockpit control positions. */
import { AIRCRAFT_SPECS } from "../core/aircraft-specs";
import type { AircraftSpec, CockpitAction, ControlInputs, IgnitionPosition } from "../core/types";
import { stepDetent } from "../game/aircraft-profile";
import type { PadReading } from "./gamepad";
import { clamp, keyboardAuthority, moveToward, stepKeyAxis } from "./shaping";

export interface KeySource {
    held: Set<string>;
    axis(positive: string, negative: string): number;
}

/** Lever travel per second; jets need finer steps. */
const THROTTLE_RATE = { piston: 0.55, turboprop: 0.4, turbofan: 0.3, none: 0 };
const RUDDER_TRIM_RATE = 0.15;
const IGNITION: IgnitionPosition[] = ["off", "right", "left", "both"];

export class Pilot {
    /** Set by the pointer layer while the mouse yoke is on: [aileron, elevator]. */
    mouseYoke: { aileron: number; elevator: number } | null = null;
    pitchActive = false;
    rollActive = false;
    pedalActive = false;
    private starterFromCockpit = false;
    private starterKeyTime = 0;
    private starterKeyUsed = false;
    private yoke = { elevator: 0, aileron: 0, rudder: 0 };
    private keyBrake = false;

    private reverseFromKey = false;

    constructor(
        readonly controls: ControlInputs,
        private readonly spec: AircraftSpec = AIRCRAFT_SPECS.c172
    ) {}

    reset(source: ControlInputs): void {
        const { switches, ...rest } = source;
        Object.assign(this.controls, rest);
        Object.assign(this.controls.switches, switches);
        this.yoke.elevator = this.yoke.aileron = this.yoke.rudder = 0;
        this.starterFromCockpit = false;
        this.starterKeyUsed = false;
        this.starterKeyTime = 0;
        this.reverseFromKey = false;
    }

    /** True while the pilot moves the throttle himself. */
    throttleDemanded(keys: KeySource, pad: PadReading | null): boolean {
        const held = ["ArrowUp", "ArrowDown", "PageUp", "PageDown"].some((code) =>
            keys.held.has(code)
        );
        return held || !!pad?.throttleRate || (pad?.throttle ?? null) !== null;
    }

    toggleGear(): void {
        this.controls.gearDown = !this.controls.gearDown;
    }

    /** Lever cycle: in, armed (with the gear down), half, full. On the ground it arms. */
    cycleSpeedBrake(onGround: boolean): string {
        const controls = this.controls;
        if (onGround) {
            const arm = controls.speedBrake === 0 && !controls.spoilersArmed;
            controls.speedBrake = 0;
            controls.spoilersArmed = arm;
        } else if (controls.speedBrake >= 1) {
            controls.speedBrake = 0;
        } else if (controls.speedBrake > 0) {
            controls.speedBrake = 1;
        } else if (controls.gearDown && !controls.spoilersArmed) {
            controls.spoilersArmed = true;
        } else {
            controls.speedBrake = 0.5;
            controls.spoilersArmed = false;
        }
        if (controls.speedBrake >= 1) return "减速板：全开";
        if (controls.speedBrake > 0) return "减速板：半开";
        return controls.spoilersArmed ? "地面扰流板：已预位" : "减速板：收起";
    }

    /** Glider air brakes in quarters; `cycle` closes them again after full. */
    stepAirBrake(direction: 1 | -1, cycle: boolean): string {
        const controls = this.controls;
        const next = controls.speedBrake + 0.25 * direction;
        controls.speedBrake = cycle && next > 1 ? 0 : clamp(next, 0, 1);
        const percent = Math.round(controls.speedBrake * 100);
        return percent ? `减速板：${percent}%` : "减速板：收起";
    }

    stepFlaps(direction: 1 | -1): void {
        this.controls.flapLever = stepDetent(this.spec, this.controls.flapLever, direction);
    }

    apply(action: CockpitAction): void {
        const controls = this.controls;
        switch (action.kind) {
            case "setThrottle":
                controls.throttle = clamp(action.value, 0, 1);
                break;
            case "setMixture":
                controls.mixture = clamp(action.value, 0, 1);
                break;
            case "changeTrim":
                controls.elevatorTrim = clamp(controls.elevatorTrim + action.delta, -1, 1);
                break;
            case "stepFlaps":
                this.stepFlaps(action.direction);
                break;
            case "toggleParkingBrake":
                controls.parkingBrake = !controls.parkingBrake;
                break;
            case "stepIgnition": {
                const current = Math.max(0, IGNITION.indexOf(controls.ignition));
                controls.ignition = IGNITION[clamp(current + action.direction, 0, 3)];
                break;
            }
            case "holdStarter":
                this.starterFromCockpit = action.active;
                controls.ignition = action.active ? "start" : "both";
                break;
            case "toggleSwitch":
                controls.switches[action.name] = !controls.switches[action.name];
                break;
            case "toggleGear":
                if (this.spec.retractableGear) this.toggleGear();
                break;
            case "setSpeedBrake":
                if (this.spec.speedBrake) controls.speedBrake = clamp(action.value, 0, 1);
                break;
            case "setReverseThrust":
                if (this.spec.reverseThrust) controls.reverseThrust = clamp(action.value, 0, 1);
                break;
            default:
                // Instrument knobs and the autopilot panel are handled by the session.
                break;
        }
    }

    update(
        delta: number,
        keys: KeySource,
        pad: PadReading | null,
        indicatedAirspeed: number,
        onGround: boolean,
        engineRunning: boolean
    ): void {
        const controls = this.controls;
        // The fighter's laws limit the load themselves; a slower ramp keeps short taps gentle.
        const fighter = this.spec.flyByWire === "fighter";
        const authority = fighter ? 1 : keyboardAuthority(indicatedAirspeed);
        const pitchKey = keys.axis("KeyS", "KeyW");
        const rollKey = keys.axis("KeyD", "KeyA");
        const pedalKey = keys.axis("KeyE", "KeyQ");
        const yoke = this.yoke;
        const pitchRate = fighter ? 0.9 : 1.4;
        yoke.elevator = stepKeyAxis(yoke.elevator, pitchKey, authority, delta, pitchRate);
        yoke.aileron = stepKeyAxis(yoke.aileron, rollKey, authority, delta, 1.8, 3.2);
        yoke.rudder = stepKeyAxis(yoke.rudder, pedalKey, onGround ? 1 : authority, delta, 1.8);

        let elevator = yoke.elevator;
        let aileron = yoke.aileron;
        let rudder = yoke.rudder;
        if (this.mouseYoke && pitchKey === 0) elevator = this.mouseYoke.elevator;
        if (this.mouseYoke && rollKey === 0) aileron = this.mouseYoke.aileron;
        if (pad?.connected) {
            if (pad.elevator !== 0) elevator = pad.elevator;
            if (pad.aileron !== 0) aileron = pad.aileron;
            if (pad.rudder !== 0) rudder = pad.rudder;
        }
        controls.elevator = elevator;
        controls.aileron = aileron;
        controls.rudder = rudder;
        this.pitchActive = pitchKey !== 0 || !!this.mouseYoke || !!pad?.elevator;
        this.rollActive = rollKey !== 0 || !!this.mouseYoke || !!pad?.aileron;
        this.pedalActive = pedalKey !== 0 || !!pad?.rudder;

        const throttleKey =
            (keys.held.has("ArrowUp") || keys.held.has("PageUp") ? 1 : 0) -
            (keys.held.has("ArrowDown") || keys.held.has("PageDown") ? 1 : 0);
        const throttleRate = throttleKey || (pad?.throttleRate ?? 0);
        controls.throttle = clamp(
            controls.throttle + throttleRate * THROTTLE_RATE[this.spec.engineKind] * delta,
            0,
            1
        );
        if (pad?.throttle !== null && pad?.throttle !== undefined) controls.throttle = pad.throttle;
        const mixtureRate = this.spec.engineKind === "piston" ? 0.5 : 0;
        controls.mixture = clamp(
            controls.mixture + keys.axis("Period", "Comma") * mixtureRate * delta,
            0,
            1
        );
        if (this.spec.engineKind !== "piston" && this.spec.engineKind !== "none") {
            const yaw = keys.axis("Period", "Comma") * RUDDER_TRIM_RATE * delta;
            controls.rudderTrim = clamp(controls.rudderTrim + yaw, -1, 1);
        }
        this.updateReverse(delta, keys.held.has("KeyY") || !!pad?.reverse, onGround);
        const trim = keys.axis("KeyG", "KeyT") || (pad?.trimRate ?? 0);
        controls.elevatorTrim = clamp(controls.elevatorTrim + trim * 0.12 * delta, -1, 1);

        const braking = Math.max(keys.held.has("Space") ? 1 : 0, pad?.brake ?? 0);
        this.keyBrake = braking > 0;
        const brake = moveToward(controls.brakeLeft, braking, delta * (this.keyBrake ? 3 : 6));
        controls.brakeLeft = controls.brakeRight = brake;

        this.updateStarter(delta, keys.held.has("KeyI"), engineRunning);
    }

    /** Holding the key pulls the throttle to idle and deploys the reversers on the ground. */
    private updateReverse(delta: number, held: boolean, onGround: boolean): void {
        const controls = this.controls;
        if (!this.spec.reverseThrust || (!held && !this.reverseFromKey)) return;
        const deploy = held && onGround;
        if (deploy) controls.throttle = 0;
        this.reverseFromKey = deploy || controls.reverseThrust > 0;
        controls.reverseThrust = moveToward(controls.reverseThrust, deploy ? 1 : 0, delta * 2);
    }

    /** Hold I to crank; with the engine running, hold I for a second to shut down. */
    private updateStarter(delta: number, held: boolean, engineRunning: boolean): void {
        const controls = this.controls;
        if (!held) {
            if (this.starterKeyUsed && controls.ignition === "start" && !this.starterFromCockpit) {
                controls.ignition = "both";
            }
            this.starterKeyUsed = false;
            this.starterKeyTime = 0;
            return;
        }
        if (!this.starterKeyUsed) {
            this.starterKeyTime += delta;
            if (!engineRunning) {
                this.starterKeyUsed = true;
                controls.ignition = "start";
            } else if (this.starterKeyTime >= 1) {
                this.starterKeyUsed = true;
                controls.ignition = "off";
            }
        }
    }
}
