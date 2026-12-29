/** Six degree of freedom flight model. Fixed 1/240 s semi-implicit Euler. */
import { Quaternion, Vector3 } from "three";
import type {
    AircraftId,
    AircraftState,
    ControlInputs,
    TerrainSampler,
    TouchdownEvent,
    WindField,
} from "../core/types";
import type { AirData, Airframe, TrimCondition } from "./airframe";
import { densityAt, trueFromCalibrated } from "./atmosphere";
import { DEGREES, FOOT, GRAVITY, KNOT } from "./c172-data";
import { updateReadouts } from "./readouts";
import { createDefaultControls, type AirReset, type GroundReset } from "./controls";
import { C172Airframe } from "./c172-airframe";
import { GliderAirframe } from "./glider/airframe";
import type { Winch } from "./glider/winch";
import { createWheelStates } from "./landing-gear";
import { A380 } from "./aircraft/a380";
import { B747 } from "./aircraft/b747";
import { F16 } from "./aircraft/f16";
import { A320 } from "./aircraft/a320";
import { KING_AIR_350 } from "./aircraft/kingair350";
import { TransportAirframe } from "./transport/airframe";
import { AIRCRAFT_SPECS } from "../core/aircraft-specs";

export { createDefaultControls, type AirReset, type GroundReset };

export const TIME_STEP = 1 / 240;
const MAXIMUM_CATCH_UP = 0.1;
const UP = new Vector3(0, 1, 0);
const RIGHT = new Vector3(1, 0, 0);
// ask21 borrows another airframe until theirs exist.
const TRANSPORTS = {
    kingair350: KING_AIR_350,
    f16: F16,
    a320: A320,
    b747: B747,
    a380: A380,
};

function createAirframe(id: AircraftId): Airframe {
    if (id === "ask21") return new GliderAirframe();
    return id === "c172"
        ? new C172Airframe()
        : new TransportAirframe(TRANSPORTS[id as keyof typeof TRANSPORTS]);
}

export class FlightModel {
    readonly state: AircraftState;
    onTouchdown: ((event: TouchdownEvent) => void) | null = null;
    /** Elevator trim control value that balances the last `resetInAir`. */
    trimSetting = 0;

    private terrain: TerrainSampler;
    private wind: WindField;
    private readonly baseMass: number;
    private readonly allowStructuralFailure: boolean;
    private readonly airframe: Airframe;
    private accumulator = 0;
    private airborneTime = 0;

    private readonly inverse = new Quaternion();
    private readonly spinStep = new Quaternion();
    private readonly airWind = new Vector3();
    private readonly leftWind = new Vector3();
    private readonly rightWind = new Vector3();
    private readonly probe = new Vector3();
    private readonly relative = new Vector3();
    private readonly force = new Vector3();
    private readonly moment = new Vector3();
    private readonly scratch = new Vector3();
    private readonly inertia = new Vector3();
    private readonly air: AirData = {
        u: 0,
        v: 0,
        w: 0,
        p: 0,
        q: 0,
        r: 0,
        leftGust: { u: 0, w: 0 },
        rightGust: { u: 0, w: 0 },
        density: 1.225,
        height: 100,
    };

    constructor(
        terrain: TerrainSampler,
        wind: WindField,
        options: { aircraft?: AircraftId; massKg?: number; allowStructuralFailure?: boolean } = {}
    ) {
        this.terrain = terrain;
        this.wind = wind;
        const id = options.aircraft ?? "c172";
        this.airframe = createAirframe(id);
        const typical = id === "c172" ? 1111 : AIRCRAFT_SPECS[id].typicalMass;
        this.baseMass = options.massKg ?? typical;
        this.allowStructuralFailure = options.allowStructuralFailure ?? true;
        this.state = {
            time: 0,
            position: new Vector3(),
            orientation: new Quaternion(),
            velocity: new Vector3(),
            angularVelocity: new Vector3(),
            indicatedAirspeed: 0,
            calibratedAirspeed: 0,
            trueAirspeed: 0,
            groundSpeed: 0,
            altitude: 0,
            heightAboveGround: 0,
            heading: 0,
            track: 0,
            pitch: 0,
            bank: 0,
            turnRate: 0,
            verticalSpeed: 0,
            angleOfAttack: 0,
            sideslip: 0,
            loadFactor: 1,
            mach: 0,
            lateralAcceleration: 0,
            flapAngle: 0,
            surfaces: { elevator: 0, aileron: 0, rudder: 0 },
            fuelLeft: this.airframe.fuelPerTank,
            fuelRight: this.airframe.fuelPerTank,
            wheels: createWheelStates(),
            engine: this.airframe.engines[0],
            engines: this.airframe.engines,
            gearPosition: 1,
            spoilerPosition: 0,
            busVoltage: 24,
            batteryCurrent: 0,
            stallWarning: 0,
            buffet: 0,
            stalled: false,
            onGround: true,
            crashed: null,
        };
    }

    get mass(): number {
        const { fuelPerTank, fuelKgPerGallon } = this.airframe;
        const burned = 2 * fuelPerTank - this.state.fuelLeft - this.state.fuelRight;
        return this.baseMass - burned * fuelKgPerGallon;
    }

    /** The winch of a glider; null for every other aircraft. */
    get winch(): Winch | null {
        return this.airframe instanceof GliderAirframe ? this.airframe.winch : null;
    }

    setTerrain(terrain: TerrainSampler): void {
        this.terrain = terrain;
    }

    setWind(wind: WindField): void {
        this.wind = wind;
    }

    private clear(heading: number): void {
        const state = this.state;
        state.time = 0;
        state.velocity.set(0, 0, 0);
        state.angularVelocity.set(0, 0, 0);
        state.fuelLeft = state.fuelRight = this.airframe.fuelPerTank;
        state.orientation.setFromAxisAngle(UP, -heading * DEGREES);
        state.crashed = null;
        state.loadFactor = 1;
        state.lateralAcceleration = 0;
        state.stallWarning = state.buffet = 0;
        state.stalled = false;
        state.surfaces.elevator = state.surfaces.aileron = state.surfaces.rudder = 0;
        for (const wheel of state.wheels) {
            wheel.onGround = false;
            wheel.compression = wheel.load = wheel.skid = wheel.spinAngle = 0;
        }
        state.gearPosition = 1;
        state.spoilerPosition = 0;
        this.airframe.reset();
        this.accumulator = 0;
        this.airborneTime = 0;
    }

    /** Engine 0 is the left-most one. A failed engine stays dead until the next reset. */
    failEngine(index: number): void {
        this.airframe.failEngine(index);
    }

    resetOnGround({ position, heading, engineRunning }: GroundReset): void {
        this.clear(heading);
        const state = this.state;
        const rest = this.airframe.restingAttitude(this.mass);
        state.orientation.multiply(this.spinStep.setFromAxisAngle(RIGHT, rest.pitch));
        state.position.set(
            position.x,
            this.terrain.heightAt(position.x, position.z) + rest.height,
            position.z
        );
        state.onGround = true;
        this.airframe.startOnGround(state, engineRunning);
        for (const wheel of state.wheels) wheel.onGround = true;
        this.readouts(densityAt(state.position.y));
    }

    resetInAir(reset: AirReset): void {
        const { position, heading, flaps } = reset;
        this.clear(heading);
        const state = this.state;
        state.position.copy(position);
        const condition = this.condition(
            reset.airspeedKnots,
            position.y,
            flaps,
            reset.gearDown ?? true,
            reset.throttle,
            reset.engineRunning
        );
        const trim = this.airframe.startInAir(state, condition);
        const speed = condition.speed;
        this.trimSetting = Math.max(-1, Math.min(1, trim.elevatorTrim));
        state.orientation.multiply(this.spinStep.setFromAxisAngle(RIGHT, trim.pitch));
        state.velocity
            .set(Math.sin(heading * DEGREES), 0, -Math.cos(heading * DEGREES))
            .multiplyScalar(speed * Math.cos(trim.climbAngle))
            .setY(speed * Math.sin(trim.climbAngle));
        this.wind.sample(state.position, this.heightOverTerrain(), 0, this.airWind);
        state.velocity.add(this.airWind);
        state.onGround = false;
        this.airborneTime = 1;
        this.readouts(condition.density);
    }

    /** Throttle for steady flight along `pathDegrees` (positive climbs); clamped to 0 … 1. */
    levelThrottle(
        airspeedKnots: number,
        altitudeMetres: number,
        flaps: number,
        gearDown: boolean,
        pathDegrees: number
    ): number {
        const condition = this.condition(airspeedKnots, altitudeMetres, flaps, gearDown, 0, true);
        let low = 0;
        let high = 1;
        for (let iteration = 0; iteration < 12; iteration++) {
            condition.throttle = (low + high) / 2;
            const climb = this.airframe.solveSteady(condition).climbAngle;
            if (climb > pathDegrees * DEGREES) high = condition.throttle;
            else low = condition.throttle;
        }
        return (low + high) / 2;
    }

    private condition(
        airspeedKnots: number,
        altitude: number,
        flaps: number,
        gearDown: boolean,
        throttle: number,
        engineRunning: boolean
    ): TrimCondition {
        const density = densityAt(altitude);
        const calibrated = this.airframe.calibratedFromIndicated(airspeedKnots, flaps);
        const speed = trueFromCalibrated(calibrated * KNOT, density);
        const mass = this.mass;
        return { speed, density, altitude, flaps, gearDown, throttle, engineRunning, mass };
    }

    step(controls: ControlInputs, delta: number): void {
        this.accumulator = Math.min(this.accumulator + delta, MAXIMUM_CATCH_UP);
        while (this.accumulator >= TIME_STEP - 1e-9) {
            this.accumulator -= TIME_STEP;
            if (this.state.crashed) {
                this.accumulator = 0;
                return;
            }
            this.substep(controls, TIME_STEP);
        }
    }

    private heightOverTerrain(): number {
        const position = this.state.position;
        return position.y - this.terrain.heightAt(position.x, position.z);
    }

    private substep(controls: ControlInputs, delta: number): void {
        const state = this.state;
        const airframe = this.airframe;
        const density = densityAt(state.position.y);
        state.time += delta;
        airframe.updateSystems(state, controls, delta);

        const height = this.heightOverTerrain();
        this.wind.sample(state.position, height, state.time, this.airWind);
        this.inverse.copy(state.orientation).invert();
        this.relative.copy(state.velocity).sub(this.airWind).applyQuaternion(this.inverse);
        const air = this.air;
        air.u = -this.relative.z;
        air.v = this.relative.x;
        air.w = -this.relative.y;
        air.p = -state.angularVelocity.z;
        air.q = state.angularVelocity.x;
        air.r = -state.angularVelocity.y;
        air.density = density;
        air.height = height;
        this.gust(-airframe.gustOffset, height, this.leftWind, air.leftGust);
        this.gust(airframe.gustOffset, height, this.rightWind, air.rightGust);
        airframe.computeLoads(state, controls, air, delta);

        const mass = this.mass;
        const spin = state.angularVelocity;
        airframe.computeGear(this.terrain, state, controls, delta);

        // Non-gravitational force in body axes.
        this.force.copy(airframe.gear.force).applyQuaternion(this.inverse).add(airframe.force);
        const loadFactor = this.force.y / (mass * GRAVITY);
        const aeroLoadFactor = airframe.force.y / (mass * GRAVITY);
        state.loadFactor = loadFactor;
        state.lateralAcceleration = -this.force.x / (mass * GRAVITY);

        airframe.inertia(mass, this.inertia);
        const inertia = this.inertia;
        this.moment.copy(airframe.gear.moment).applyQuaternion(this.inverse).add(airframe.moment);
        // Total angular momentum includes the rotors.
        const momentumX = inertia.x * spin.x + airframe.rotor.x;
        const momentumY = inertia.y * spin.y + airframe.rotor.y;
        const momentumZ = inertia.z * spin.z + airframe.rotor.z;
        this.scratch.set(
            spin.y * momentumZ - spin.z * momentumY,
            spin.z * momentumX - spin.x * momentumZ,
            spin.x * momentumY - spin.y * momentumX
        );
        this.moment.sub(this.scratch);

        this.force.applyQuaternion(state.orientation).divideScalar(mass);
        this.force.y -= GRAVITY;
        const verticalBefore = state.velocity.y;
        state.velocity.addScaledVector(this.force, delta);
        state.position.addScaledVector(state.velocity, delta);
        spin.x += (this.moment.x / inertia.x) * delta;
        spin.y += (this.moment.y / inertia.y) * delta;
        spin.z += (this.moment.z / inertia.z) * delta;
        if (spin.length() > airframe.maximumSpin) spin.setLength(airframe.maximumSpin);
        const rate = spin.length();
        if (rate > 1e-9) {
            this.scratch.copy(spin).divideScalar(rate);
            this.spinStep.setFromAxisAngle(this.scratch, rate * delta);
            state.orientation.multiply(this.spinStep).normalize();
        }

        this.contacts(verticalBefore, delta);
        this.readouts(density);
        this.structuralLimits(aeroLoadFactor);
    }

    private gust(
        offset: number,
        height: number,
        target: Vector3,
        gust: { u: number; w: number }
    ): void {
        this.probe
            .set(offset, 0, 0)
            .applyQuaternion(this.state.orientation)
            .add(this.state.position);
        this.wind.sample(this.probe, height, this.state.time, target);
        target.subVectors(this.airWind, target).applyQuaternion(this.inverse);
        gust.u = -target.z;
        gust.w = -target.y;
    }

    private contacts(verticalBefore: number, delta: number): void {
        const state = this.state;
        const wheels = state.wheels;
        const mainContact = wheels[1].onGround || wheels[2].onGround;
        state.onGround = mainContact || wheels[0].onGround;
        if (this.airframe.gear.crash) state.crashed = this.airframe.gear.crash;
        if (mainContact && this.airborneTime >= 0.5) {
            const sink = Math.max(0, -verticalBefore / FOOT) * 60;
            if (sink > this.airframe.crashSinkRate) state.crashed = "hardLanding";
            this.readouts(densityAt(state.position.y));
            if (this.onTouchdown) {
                const crab = ((state.track - state.heading + 540) % 360) - 180;
                this.onTouchdown({
                    time: state.time,
                    position: state.position.clone(),
                    sinkRateFeetPerMinute: sink,
                    indicatedAirspeed: state.indicatedAirspeed,
                    pitch: state.pitch,
                    bank: state.bank,
                    heading: state.heading,
                    crabAngle: crab,
                });
            }
        }
        const landed = this.airframe.landsOnMains ? mainContact : state.onGround;
        if (landed) this.airborneTime = 0;
        else this.airborneTime += delta;
    }

    private structuralLimits(loadFactor: number): void {
        const state = this.state;
        if (!this.allowStructuralFailure || state.crashed) return;
        state.crashed = this.airframe.exceededLimit(state, loadFactor);
    }

    private readouts(density: number): void {
        const state = this.state;
        updateReadouts(state, this.airWind, density, this.airframe);
        state.heightAboveGround = this.airframe.wheelClearance(state, this.terrain);
    }
}
