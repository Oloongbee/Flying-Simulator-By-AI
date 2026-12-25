/** Derives the instrument-facing quantities of the state from its motion. */
import { Quaternion, Vector3 } from "three";
import type { AircraftState } from "../core/types";
import type { Airframe } from "./airframe";
import { calibratedFromTrue, temperatureAt } from "./atmosphere";
import { DEGREES, FOOT, KNOT } from "./c172-data";

const inverse = new Quaternion();
const relative = new Vector3();
const scratch = new Vector3();
const probe = new Vector3();

export function updateReadouts(
    state: AircraftState,
    airWind: Vector3,
    density: number,
    airframe: Airframe
): void {
    inverse.copy(state.orientation).invert();
    relative.copy(state.velocity).sub(airWind).applyQuaternion(inverse);
    const speed = relative.length();
    state.trueAirspeed = speed / KNOT;
    state.calibratedAirspeed = calibratedFromTrue(speed, density) / KNOT;
    // The pitot tube only senses the forward component.
    const pitot = calibratedFromTrue(Math.max(0, -relative.z), density) / KNOT;
    state.mach = speed / Math.sqrt(401.87 * temperatureAt(state.position.y));
    state.groundSpeed = Math.hypot(state.velocity.x, state.velocity.z) / KNOT;
    state.altitude = state.position.y;

    const nose = scratch.set(0, 0, -1).applyQuaternion(state.orientation);
    state.pitch = Math.asin(Math.max(-1, Math.min(1, nose.y))) / DEGREES;
    state.heading = (Math.atan2(nose.x, -nose.z) / DEGREES + 360) % 360;
    const rightY = probe.set(1, 0, 0).applyQuaternion(state.orientation).y;
    const upY = probe.set(0, 1, 0).applyQuaternion(state.orientation).y;
    state.bank = Math.atan2(-rightY, upY) / DEGREES;
    state.track =
        state.groundSpeed > 2
            ? (Math.atan2(state.velocity.x, -state.velocity.z) / DEGREES + 360) % 360
            : state.heading;
    probe.copy(state.angularVelocity).applyQuaternion(state.orientation);
    state.turnRate = -probe.y / DEGREES;
    state.verticalSpeed = (state.velocity.y / FOOT) * 60;
    const moving = speed > 3;
    state.angleOfAttack = moving ? Math.atan2(-relative.y, -relative.z) / DEGREES : 0;
    state.sideslip = moving ? Math.asin(relative.x / speed) / DEGREES : 0;
    airframe.indicate(state, pitot, speed);
}
