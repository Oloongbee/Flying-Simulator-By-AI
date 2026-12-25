/** Retractable tricycle gear with anti-skid brakes, plus structural contact points. */
import { Vector3 } from "three";
import type {
    AircraftState,
    ControlInputs,
    CrashReason,
    SurfaceKind,
    TerrainSampler,
    WheelState,
} from "../../core/types";
import type { GroundContacts } from "../airframe";
import { DEGREES, GRAVITY } from "../c172-data";
import type { TransportData } from "./data";

interface Wheel {
    x: number;
    /** Body y with the strut fully extended. */
    y: number;
    z: number;
    stiffness: number;
    damping: number;
    tyreStiffness: number;
    tyreDamping: number;
    side: -1 | 0 | 1;
}

const GRIP: Record<SurfaceKind, { rolling: number; lateral: number; brake: number }> = {
    runway: { rolling: 0.012, lateral: 0.7, brake: 1 },
    taxiway: { rolling: 0.012, lateral: 0.7, brake: 1 },
    grass: { rolling: 0.07, lateral: 0.5, brake: 0.65 },
    rough: { rolling: 0.14, lateral: 0.5, brake: 0.6 },
    water: { rolling: 0.5, lateral: 0.3, brake: 0.5 },
};
const RELAXATION_LENGTH = 0.8;

export class TransportGear implements GroundContacts {
    readonly force = new Vector3();
    readonly moment = new Vector3();
    crash: CrashReason | null = null;
    private readonly wheels: Wheel[];
    private readonly deflectionForward = [0, 0, 0];
    private readonly deflectionSide = [0, 0, 0];
    private readonly point = new Vector3();
    private readonly arm = new Vector3();
    private readonly pointVelocity = new Vector3();
    private readonly spin = new Vector3();
    private readonly normal = new Vector3();
    private readonly forward = new Vector3();
    private readonly side = new Vector3();
    private readonly contactForce = new Vector3();
    private readonly reach: number;

    constructor(
        private readonly data: TransportData,
        private readonly typicalMass: number
    ) {
        const gear = data.gear;
        const noseShare = gear.mainZ / (gear.mainZ - gear.noseZ);
        const make = (x: number, z: number, share: number, side: -1 | 0 | 1): Wheel => {
            const carried = share * typicalMass;
            const stiffness = (carried * GRAVITY) / gear.compression;
            return {
                x,
                y: -gear.height - gear.compression,
                z,
                stiffness,
                damping: 1.3 * Math.sqrt(stiffness * carried),
                tyreStiffness: carried * 120,
                tyreDamping: carried * 14,
                side,
            };
        };
        const half = gear.track / 2;
        this.wheels = [
            make(0, gear.noseZ, noseShare, 0),
            make(-half, gear.mainZ, (1 - noseShare) / 2, -1),
            make(half, gear.mainZ, (1 - noseShare) / 2, 1),
        ];
        this.reach = data.span;
    }

    reset(): void {
        this.deflectionForward.fill(0);
        this.deflectionSide.fill(0);
        this.crash = null;
    }

    restingAttitude(mass: number): { height: number; pitch: number } {
        const gear = this.data.gear;
        // All struts compress alike because their stiffness follows the weight they carry.
        const compression = (gear.compression * mass) / this.typicalMass;
        return { height: gear.height + gear.compression - compression, pitch: 0 };
    }

    clearance(state: AircraftState, terrain: TerrainSampler): number {
        let clearance = Infinity;
        for (const wheel of this.wheels) {
            this.point
                .set(wheel.x, wheel.y, wheel.z)
                .applyQuaternion(state.orientation)
                .add(state.position);
            const ground = terrain.heightAt(this.point.x, this.point.z);
            clearance = Math.min(clearance, this.point.y - ground);
        }
        return Math.max(0, clearance);
    }

    private readNormal(terrain: TerrainSampler, east: number, south: number): void {
        const slopeEast = terrain.heightAt(east + 0.5, south) - terrain.heightAt(east - 0.5, south);
        const slopeSouth =
            terrain.heightAt(east, south + 0.5) - terrain.heightAt(east, south - 0.5);
        this.normal.set(-slopeEast, 1, -slopeSouth).normalize();
    }

    private locate(x: number, y: number, z: number, state: AircraftState): void {
        this.arm.set(x, y, z).applyQuaternion(state.orientation);
        this.point.copy(this.arm).add(state.position);
        this.pointVelocity.crossVectors(this.spin, this.arm).add(state.velocity);
    }

    private apply(): void {
        const force = this.contactForce;
        const arm = this.arm;
        this.force.add(force);
        this.moment.x += arm.y * force.z - arm.z * force.y;
        this.moment.y += arm.z * force.x - arm.x * force.z;
        this.moment.z += arm.x * force.y - arm.y * force.x;
    }

    step(
        terrain: TerrainSampler,
        state: AircraftState,
        controls: ControlInputs,
        mass: number,
        delta: number
    ): void {
        this.force.set(0, 0, 0);
        this.moment.set(0, 0, 0);
        this.spin.copy(state.angularVelocity).applyQuaternion(state.orientation);
        const { x, y, z } = state.position;
        const clear = y - terrain.heightAt(x, z) > this.reach;
        for (let index = 0; index < 3; index++) {
            const wheel = state.wheels[index];
            if (clear || state.gearPosition < 0.95) this.lift(index, wheel);
            else this.wheel(index, terrain, state, controls, wheel, delta);
        }
        if (!clear) this.structure(terrain, state, mass);
        if (terrain.obstacleAt(x, y, z)) this.crash = "obstacle";
    }

    private lift(index: number, wheel: WheelState): void {
        wheel.onGround = false;
        wheel.compression = wheel.load = wheel.skid = 0;
        this.deflectionForward[index] = this.deflectionSide[index] = 0;
    }

    private wheel(
        index: number,
        terrain: TerrainSampler,
        state: AircraftState,
        controls: ControlInputs,
        wheel: WheelState,
        delta: number
    ): void {
        const spec = this.wheels[index];
        const gear = this.data.gear;
        this.locate(spec.x, spec.y, spec.z, state);
        const { x, z } = this.point;
        const penetration = terrain.heightAt(x, z) - this.point.y;
        if (penetration <= 0) {
            this.lift(index, wheel);
            return;
        }
        const surface = terrain.surfaceAt(x, z);
        if (surface === "water") this.crash = "water";
        this.readNormal(terrain, x, z);
        const compression = penetration * this.normal.y;
        if (compression > gear.compression * 4.5) this.crash = "hardLanding";
        const closing = -this.pointVelocity.dot(this.normal);
        const bottoming = Math.max(0, compression - gear.compression * 1.8) * spec.stiffness * 3;
        const load = Math.max(0, spec.stiffness * compression + bottoming + spec.damping * closing);
        wheel.onGround = true;
        wheel.compression = compression;
        wheel.load = load;

        let steer = 0;
        if (spec.side === 0) {
            // Tiller range at taxi speed, pedal range on the runway.
            const slow = Math.max(0, Math.min(1, (18 - state.velocity.length()) / 13));
            steer =
                controls.rudder *
                (gear.steerFast + (gear.steerSlow - gear.steerFast) * slow * slow) *
                DEGREES;
        }
        this.forward.set(Math.sin(steer), 0, -Math.cos(steer)).applyQuaternion(state.orientation);
        this.forward.addScaledVector(this.normal, -this.forward.dot(this.normal)).normalize();
        this.side.crossVectors(this.forward, this.normal);
        const rollSpeed = this.pointVelocity.dot(this.forward);
        const slipSpeed = this.pointVelocity.dot(this.side);
        wheel.spinAngle =
            (wheel.spinAngle + (rollSpeed / gear.wheelRadius) * delta) % (Math.PI * 2);

        const grip = GRIP[surface];
        let brake = controls.parkingBrake ? 1 : 0;
        if (spec.side === -1) brake = Math.max(brake, controls.brakeLeft);
        if (spec.side === 1) brake = Math.max(brake, controls.brakeRight);
        if (spec.side === 0) brake = 0;

        // Anti-skid keeps the braking force just below what the tyre can hold.
        const brakeFriction = brake * gear.brakeFriction * grip.brake;
        const forwardLimit = (grip.rolling + brakeFriction) * load;
        const sideLimit = grip.lateral * load;
        const forwardMax = forwardLimit / spec.tyreStiffness;
        const sideMax = sideLimit / spec.tyreStiffness;
        let longitudinal = this.deflectionForward[index] + rollSpeed * delta;
        let lateral = this.deflectionSide[index];
        lateral += (slipSpeed - (Math.abs(rollSpeed) * lateral) / RELAXATION_LENGTH) * delta;
        longitudinal = Math.max(-forwardMax, Math.min(forwardMax, longitudinal));
        lateral = Math.max(-sideMax, Math.min(sideMax, lateral));
        this.deflectionForward[index] = longitudinal;
        this.deflectionSide[index] = lateral;

        let forwardForce = -spec.tyreStiffness * longitudinal - spec.tyreDamping * rollSpeed;
        forwardForce = Math.max(-forwardLimit, Math.min(forwardLimit, forwardForce));
        const dampingFade = 1 / (1 + Math.abs(rollSpeed));
        let sideForce = -spec.tyreStiffness * lateral - spec.tyreDamping * slipSpeed * dampingFade;
        sideForce = Math.max(-sideLimit, Math.min(sideLimit, sideForce));
        const total = Math.hypot(forwardForce, sideForce);
        const circle = Math.max(grip.lateral, brakeFriction) * load;
        if (total > circle && total > 0) {
            forwardForce *= circle / total;
            sideForce *= circle / total;
        }
        wheel.skid = Math.min(1, Math.abs(slipSpeed) / 3) * Math.min(1, total / (circle + 1) + 0.2);

        // Tyre forces act at ground level.
        this.contactForce
            .copy(this.normal)
            .multiplyScalar(load)
            .addScaledVector(this.forward, forwardForce)
            .addScaledVector(this.side, sideForce);
        this.apply();
    }

    private structure(terrain: TerrainSampler, state: AircraftState, mass: number): void {
        for (const hard of this.data.structure) {
            this.locate(hard.x, hard.y, hard.z, state);
            const { x, y, z } = this.point;
            if (terrain.obstacleAt(x, y, z)) this.crash = "obstacle";
            const penetration = terrain.heightAt(x, z) - y;
            if (penetration <= 0) continue;
            if (terrain.surfaceAt(x, z) === "water") {
                this.crash = "water";
                continue;
            }
            this.readNormal(terrain, x, z);
            const closing = -this.pointVelocity.dot(this.normal);
            if (hard.tolerance === 0 || closing > hard.tolerance || penetration > 0.8) {
                this.crash = hard.reason;
                continue;
            }
            const load = Math.max(0, mass * (30 * penetration + 5 * closing));
            const slide = this.pointVelocity.length();
            this.contactForce
                .copy(this.normal)
                .multiplyScalar(load)
                .addScaledVector(this.pointVelocity, (-0.35 * load) / Math.max(1, slide));
            this.apply();
        }
    }
}
