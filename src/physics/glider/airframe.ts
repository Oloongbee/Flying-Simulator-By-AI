/** The ASK 21: strip aerodynamics, its own undercarriage and the winch cable. */
import { Quaternion, Vector3 } from "three";
import { AIRCRAFT_SPECS } from "../../core/aircraft-specs";
import type {
    AircraftState,
    ControlInputs,
    CrashReason,
    EngineState,
    TerrainSampler,
} from "../../core/types";
import type { AirData, Airframe, TrimCondition, TrimSolution } from "../airframe";
import { DEGREES, GRAVITY } from "../c172-data";
import { GliderAerodynamics, steadyGlide, type GliderSurfaces } from "./aerodynamics";
import { GLIDER } from "./data";
import { GliderGear } from "./gear";
import { HOOK, Winch } from "./winch";

const clamp = (value: number, low: number, high: number) => Math.max(low, Math.min(high, value));

const stillEngine = (): EngineState => ({
    running: false,
    failed: false,
    cranking: false,
    revolutionsPerMinute: 0,
    powerFraction: 0,
    fuelFlow: 0,
    exhaustGasTemperature: 0,
    oilTemperature: 0,
    oilPressure: 0,
    thrust: 0,
    propellerAngle: 0,
    lowSpool: 0,
    highSpool: 0,
    torque: 0,
    reverser: 0,
});

export class GliderAirframe implements Airframe {
    readonly engines = [stillEngine()];
    readonly gustOffset = 0.3 * GLIDER.span;
    readonly fuelPerTank = 0;
    readonly fuelKgPerGallon = 0;
    readonly maximumSpin = 6;
    readonly landsOnMains = true;
    readonly crashSinkRate = AIRCRAFT_SPECS.ask21.touchdown.crash;
    readonly force = new Vector3();
    readonly moment = new Vector3();
    readonly rotor = new Vector3();
    readonly gear = new GliderGear();
    readonly winch = new Winch();
    private readonly aerodynamics = new GliderAerodynamics();
    private readonly surfaces: GliderSurfaces = {
        elevator: 0,
        aileron: 0,
        rudder: 0,
        trim: 0,
        brake: 0,
    };
    private readonly inverse = new Quaternion();
    private readonly hook = new Vector3();
    private readonly pull = new Vector3();
    private readonly arm = new Vector3();

    inertia(mass: number, target: Vector3): void {
        const scale = mass / GLIDER.inertiaMass;
        target.set(
            GLIDER.inertiaPitch * scale,
            GLIDER.inertiaYaw * scale,
            GLIDER.inertiaRoll * scale
        );
    }

    reset(): void {
        this.gear.reset();
        this.winch.reset();
    }

    failEngine(): void {
        // There is no engine to fail.
        this.engines[0].failed = true;
    }

    startOnGround(state: AircraftState): void {
        this.engines[0].failed = false;
        state.spoilerPosition = 0;
        state.busVoltage = 12;
    }

    restingAttitude(): { height: number; pitch: number } {
        return GliderGear.restingAttitude();
    }

    startInAir(state: AircraftState, condition: TrimCondition): TrimSolution {
        this.engines[0].failed = false;
        state.busVoltage = 12;
        return this.solveSteady(condition);
    }

    solveSteady(condition: TrimCondition): TrimSolution {
        const { speed, density, mass } = condition;
        const glide = steadyGlide(speed, density, mass * GRAVITY);
        const climbAngle = -Math.atan(glide.ratio);
        return { pitch: glide.angle + climbAngle, climbAngle, elevatorTrim: glide.trim };
    }

    updateSystems(state: AircraftState, controls: ControlInputs, delta: number): void {
        const step = 3 * delta;
        const wanted = clamp(controls.speedBrake, 0, 1);
        state.spoilerPosition += clamp(wanted - state.spoilerPosition, -step, step);
        state.batteryCurrent = 0;
    }

    computeLoads(state: AircraftState, controls: ControlInputs, air: AirData, delta: number): void {
        const surfaces = this.surfaces;
        surfaces.elevator = controls.elevator;
        surfaces.aileron = controls.aileron;
        surfaces.rudder = controls.rudder;
        surfaces.trim = controls.elevatorTrim;
        surfaces.brake = state.spoilerPosition;
        state.surfaces.elevator = -controls.elevator * 25 * DEGREES;
        state.surfaces.aileron = controls.aileron * 25 * DEGREES;
        state.surfaces.rudder = -controls.rudder * 30 * DEGREES;

        const loads = this.aerodynamics.compute(air, surfaces);
        this.force.set(loads.right, -loads.down, -loads.forward);
        this.moment.set(loads.pitch, -loads.yaw, -loads.roll);

        const { status } = this.winch;
        // A helper walks with the wing tip until the run has started.
        const held =
            status === "ready" ||
            status === "signal" ||
            (status === "pulling" && state.groundSpeed < 8);
        if (held && state.onGround) {
            this.moment.z += state.bank * DEGREES * 30000 - air.p * -6000;
        } else if (state.onGround && state.groundSpeed < 4) {
            // Nobody is there: one wing is always a little heavier.
            this.moment.z -= state.bank < -0.5 ? -60 : 60;
        }

        this.hook.copy(HOOK).applyQuaternion(state.orientation).add(state.position);
        const weight = GLIDER.inertiaMass * GRAVITY;
        this.winch.step(this.hook, state.indicatedAirspeed, -loads.down, weight, delta, this.pull);
        if (this.winch.status === "pulling") {
            this.inverse.copy(state.orientation).invert();
            this.pull.applyQuaternion(this.inverse);
            this.force.add(this.pull);
            this.moment.add(this.arm.crossVectors(HOOK, this.pull));
        }
    }

    computeGear(
        terrain: TerrainSampler,
        state: AircraftState,
        controls: ControlInputs,
        delta: number
    ): void {
        this.gear.step(
            terrain,
            state.position,
            state.orientation,
            state.velocity,
            state.angularVelocity,
            controls,
            state.wheels,
            delta
        );
    }

    wheelClearance(state: AircraftState, terrain: TerrainSampler): number {
        return this.gear.clearance(state.position, state.orientation, terrain);
    }

    indicate(state: AircraftState, pitot: number): void {
        state.indicatedAirspeed = pitot;
        const flying = !state.onGround && pitot > 20 ? 1 : 0;
        const { alpha, warningAlpha, stallAlpha } = this.aerodynamics;
        const onset = clamp((alpha - warningAlpha) / (stallAlpha - warningAlpha), 0, 1);
        state.stallWarning = onset * flying;
        state.buffet = onset * flying;
        state.stalled = alpha > stallAlpha && flying > 0;
    }

    calibratedFromIndicated(knots: number): number {
        return knots;
    }

    exceededLimit(state: AircraftState, loadFactor: number): CrashReason | null {
        if (loadFactor > GLIDER.positiveLoad || loadFactor < GLIDER.negativeLoad) {
            return "overstress";
        }
        const { neverExceed } = AIRCRAFT_SPECS.ask21.speeds;
        return state.indicatedAirspeed > 1.1 * neverExceed ? "overspeed" : null;
    }
}
