/** Writes the posture of a scripted aircraft into the state that the exterior models read. */
import { Euler, Vector3 } from "three";
import type { AircraftId, AircraftState, ControlInputs, TerrainSampler } from "../core/types";
import { AIRCRAFT_SPECS } from "../core/aircraft-specs";
import { isJet } from "../game/aircraft-profile";
import { FEET_PER_METRE, KNOTS_PER_METRE_PER_SECOND } from "../game/runway";
import { createDefaultControls, FlightModel } from "../physics/flight-model";
import { createWindField } from "../physics/wind";

const DEGREES = Math.PI / 180;
const CALM = createWindField({ windDirection: 0, windSpeed: 0, gustSpeed: 0, turbulence: 0 });
const FLAT: TerrainSampler = {
    heightAt: () => 0,
    surfaceAt: () => "runway",
    obstacleAt: () => false,
};

export interface Posture {
    east: number;
    south: number;
    /** Metres above sea level under the wheels, and of the wheels above that. */
    ground: number;
    height: number;
    heading: number;
    /** Degrees, positive nose up; added to the attitude at rest while on the ground. */
    pitch: number;
    bank: number;
    /** Metres per second along the track and upwards. */
    speed: number;
    climb: number;
    /** 0 … 1 */
    power: number;
    flaps: number;
    gear: number;
    spoilers: number;
    running: boolean;
    /** On the runway or in the air. */
    active: boolean;
}

/** One aircraft that is moved, not flown. */
export class Figure {
    readonly state: AircraftState;
    readonly controls: ControlInputs = createDefaultControls();
    /** Attitude in degrees and height of the centre of gravity at rest on the wheels. */
    readonly restPitch: number;
    private readonly restHeight: number;
    private readonly restCompression: number[];
    private readonly angles = new Euler();

    constructor(readonly id: AircraftId) {
        const massKg = AIRCRAFT_SPECS[id].typicalMass;
        const model = new FlightModel(FLAT, CALM, id === "c172" ? {} : { aircraft: id, massKg });
        model.resetOnGround({ position: new Vector3(), heading: 0, engineRunning: true });
        this.state = model.state;
        this.restPitch = this.state.pitch;
        this.restHeight = this.state.position.y;
        this.restCompression = this.state.wheels.map((wheel) => wheel.compression);
    }

    write(posture: Posture, delta: number): void {
        const { state, controls } = this;
        const { heading, bank, speed, height, power, running, active } = posture;
        const airborne = height > 0.3;
        const pitch = posture.pitch + (airborne ? 0 : this.restPitch);
        state.time += delta;
        state.position.set(posture.east, posture.ground + height + this.restHeight, posture.south);
        this.angles.set(pitch * DEGREES, -heading * DEGREES, -bank * DEGREES, "YXZ");
        state.orientation.setFromEuler(this.angles);
        const [east, south] = [Math.sin(heading * DEGREES), -Math.cos(heading * DEGREES)];
        state.velocity.set(east * speed, posture.climb, south * speed);
        state.heading = state.track = ((heading % 360) + 360) % 360;
        state.pitch = pitch;
        state.bank = bank;
        state.groundSpeed = Math.abs(speed) * KNOTS_PER_METRE_PER_SECOND;
        state.indicatedAirspeed = state.groundSpeed;
        state.altitude = state.position.y;
        state.heightAboveGround = height;
        state.verticalSpeed = posture.climb * FEET_PER_METRE * 60;
        state.onGround = !airborne;
        state.flapAngle = posture.flaps;
        state.gearPosition = posture.gear;
        state.spoilerPosition = posture.spoilers;
        const load = Math.max(0, 1 - height / 0.3);
        state.wheels.forEach((wheel, i) => {
            wheel.compression = this.restCompression[i] * load;
            wheel.onGround = !airborne;
            if (!airborne) wheel.spinAngle += speed * delta * 2;
        });
        const jet = isJet(AIRCRAFT_SPECS[this.id]);
        for (const engine of state.engines) {
            engine.running = running;
            engine.powerFraction = running ? power : 0;
            engine.lowSpool = running ? (jet ? 22 + power * 72 : 70 + power * 30) : 0;
            engine.revolutionsPerMinute = running ? 1000 + power * (jet ? 0 : 1500) : 0;
            const turns = (engine.revolutionsPerMinute / 60) * delta;
            engine.propellerAngle = (engine.propellerAngle + turns * Math.PI * 2) % (Math.PI * 2);
        }
        const { switches } = controls;
        switches.battery = switches.navigationLights = running;
        switches.beacon = running;
        switches.strobe = switches.landingLight = running && active;
    }
}
