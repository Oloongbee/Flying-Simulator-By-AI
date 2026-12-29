/** Default control positions and reset descriptions. */
import type { Vector3 } from "three";
import type { ControlInputs } from "../core/types";

export function createDefaultControls(): ControlInputs {
    return {
        elevator: 0,
        aileron: 0,
        rudder: 0,
        throttle: 0,
        mixture: 1,
        flapLever: 0,
        elevatorTrim: 0,
        brakeLeft: 0,
        brakeRight: 0,
        parkingBrake: true,
        ignition: "both",
        switches: {
            battery: true,
            alternator: true,
            avionics: true,
            fuelPump: false,
            beacon: true,
            strobe: false,
            navigationLights: false,
            landingLight: false,
        },
        gearDown: true,
        speedBrake: 0,
        spoilersArmed: false,
        reverseThrust: 0,
        rudderTrim: 0,
    };
}

export interface GroundReset {
    position: Vector3;
    heading: number;
    engineRunning: boolean;
}

export interface AirReset extends GroundReset {
    /** Indicated. */
    airspeedKnots: number;
    flaps: number;
    /** Defaults to true. */
    gearDown?: boolean;
    throttle: number;
}
