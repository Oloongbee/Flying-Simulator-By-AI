/** Speed hold with the throttle levers, speed limits of each configuration. */
import type { AircraftSpec, AircraftState, ControlInputs } from "../core/types";
import { pathAngle } from "./inner-loops";
import { approach, clamp } from "./plant";

/** Lowest speed the automation accepts with this flap lever, knots. */
export function minimumSpeed(spec: AircraftSpec, flapLever: number, gearDown = false): number {
    const { minimumClean, final } = spec.speeds;
    if (spec.flyByWire === "fighter" && gearDown) return final - 5;
    if (flapLever <= 0) return minimumClean * 0.9;
    const share = Math.min(1, flapLever / spec.flaps.landing);
    if (share >= 1) return final - 5;
    return final + (minimumClean - final) * (1 - Math.sqrt(share)) * 0.6;
}

export function maximumSpeed(spec: AircraftSpec, controls: ControlInputs): number {
    let limit = spec.speeds.neverExceed - 10;
    const detent = spec.flapDetents.find((each) => each.degrees >= controls.flapLever);
    if (detent?.maximumSpeed) limit = Math.min(limit, detent.maximumSpeed - 5);
    const gear = spec.speeds.maximumGearExtended;
    if (controls.gearDown && gear) limit = Math.min(limit, gear - 5);
    return limit;
}

export class Autothrottle {
    private integral = 0;
    private speed = 0;
    private acceleration = 0;

    constructor(private readonly spec: AircraftSpec) {}

    engage(controls: ControlInputs, aircraft: AircraftState): void {
        this.speed = aircraft.indicatedAirspeed;
        this.acceleration = 0;
        this.integral = controls.throttle - this.pathThrottle(aircraft);
    }

    /** Extra throttle needed to climb. */
    private pathThrottle(aircraft: AircraftState): number {
        return clamp(1.6 * Math.sin(pathAngle(aircraft)), -0.25, 0.25);
    }

    apply(
        controls: ControlInputs,
        aircraft: AircraftState,
        selected: number,
        retard: boolean,
        delta: number
    ): void {
        if (delta <= 0) return;
        if (retard) {
            controls.throttle = approach(controls.throttle, 0, 0.25 * delta);
            return;
        }
        const { spec } = this;
        const mach = spec.speeds.maximumMach;
        let highest = maximumSpeed(spec, controls);
        if (mach && aircraft.mach > 0.3) {
            highest = Math.min(
                highest,
                (aircraft.indicatedAirspeed * (mach - 0.01)) / aircraft.mach
            );
        }
        const target = clamp(
            selected,
            Math.min(highest, minimumSpeed(spec, controls.flapLever, controls.gearDown)),
            highest
        );
        const previous = this.speed;
        this.speed += (aircraft.indicatedAirspeed - this.speed) * Math.min(1, delta / 0.8);
        const change = (this.speed - previous) / delta;
        this.acceleration += (change - this.acceleration) * Math.min(1, delta / 0.8);
        const error = target - this.speed;
        const forward = this.pathThrottle(aircraft);
        const wanted = this.integral + forward + 0.035 * error - 0.12 * this.acceleration;
        const winding =
            (wanted > (spec.afterburner ?? 1) && error > 0) || (wanted < 0 && error < 0);
        // Not while the speed is already closing on the target, or slowing down would undershoot.
        const closing = Math.abs(error) > 3 && this.acceleration * Math.sign(error) > 0.3;
        if (!winding && !closing) this.integral += 0.006 * clamp(error, -10, 10) * delta;
        const most = spec.afterburner ?? 1;
        controls.throttle = approach(controls.throttle, clamp(wanted, 0, most), 0.3 * delta);
    }
}
