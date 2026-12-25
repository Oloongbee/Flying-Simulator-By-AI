/** Spring-damper wheels with stick-slip tyres, plus structural contact points. */
import { Quaternion, Vector3 } from "three";
import type {
    ControlInputs,
    CrashReason,
    SurfaceKind,
    TerrainSampler,
    WheelState,
} from "../core/types";
import { DEGREES, GRAVITY } from "./c172-data";

interface WheelSpec {
    /** Static contact point in three.js body axes. */
    x: number;
    z: number;
    stiffness: number;
    damping: number;
    /** Share of the weight carried when standing still. */
    share: number;
    tyreStiffness: number;
    tyreDamping: number;
    braked: -1 | 0 | 1;
}

const STATIC_HEIGHT = 1.3;
const REFERENCE_MASS = 1111;
const WHEELS: WheelSpec[] = [
    {
        x: 0,
        z: -1.36,
        stiffness: 27000,
        damping: 2600,
        share: 0.166,
        tyreStiffness: 40000,
        tyreDamping: 3000,
        braked: 0,
    },
    {
        x: -1.27,
        z: 0.27,
        stiffness: 60000,
        damping: 6500,
        share: 0.417,
        tyreStiffness: 90000,
        tyreDamping: 7000,
        braked: -1,
    },
    {
        x: 1.27,
        z: 0.27,
        stiffness: 60000,
        damping: 6500,
        share: 0.417,
        tyreStiffness: 90000,
        tyreDamping: 7000,
        braked: 1,
    },
];
const staticCompression = (spec: WheelSpec) =>
    (spec.share * REFERENCE_MASS * GRAVITY) / spec.stiffness;
/** Body y of each wheel with the strut fully extended. */
const EXTENDED_Y = WHEELS.map((spec) => -STATIC_HEIGHT - staticCompression(spec));

interface HardPoint {
    point: Vector3;
    reason: CrashReason;
    /** Contact speed (m/s) the structure survives; 0 means any touch is fatal. */
    tolerance: number;
}

const HARD_POINTS: HardPoint[] = [
    { point: new Vector3(-5.5, 0.72, 0.2), reason: "wingStrike", tolerance: 0 },
    { point: new Vector3(5.5, 0.72, 0.2), reason: "wingStrike", tolerance: 0 },
    { point: new Vector3(0, -1.06, -2.1), reason: "propellerStrike", tolerance: 0 },
    { point: new Vector3(0, -0.12, 5.4), reason: "terrain", tolerance: 2.2 },
    { point: new Vector3(0, -0.55, -2.2), reason: "terrain", tolerance: 1 },
    { point: new Vector3(0, -0.7, 0.3), reason: "terrain", tolerance: 1 },
    { point: new Vector3(0, 0.75, 0), reason: "terrain", tolerance: 0 },
    { point: new Vector3(0, 1.45, 5.2), reason: "terrain", tolerance: 0 },
    { point: new Vector3(-1.7, 0.05, 4.7), reason: "terrain", tolerance: 0 },
    { point: new Vector3(1.7, 0.05, 4.7), reason: "terrain", tolerance: 0 },
];

const GRIP: Record<SurfaceKind, { rolling: number; lateral: number; brake: number }> = {
    runway: { rolling: 0.02, lateral: 0.75, brake: 0.55 },
    taxiway: { rolling: 0.02, lateral: 0.75, brake: 0.55 },
    grass: { rolling: 0.06, lateral: 0.55, brake: 0.4 },
    rough: { rolling: 0.12, lateral: 0.55, brake: 0.4 },
    water: { rolling: 0.5, lateral: 0.3, brake: 0.3 },
};

const RELAXATION_LENGTH = 0.3;
const WHEEL_RADIUS = 0.2;

export function createWheelStates(): [WheelState, WheelState, WheelState] {
    const make = () => ({ onGround: false, compression: 0, load: 0, skid: 0, spinAngle: 0 });
    return [make(), make(), make()];
}

export class LandingGear {
    /** World frame force and moment about the CG. */
    readonly force = new Vector3();
    readonly moment = new Vector3();
    crash: CrashReason | null = null;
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

    reset(): void {
        this.deflectionForward.fill(0);
        this.deflectionSide.fill(0);
        this.crash = null;
    }

    /** CG height and pitch (radians, nose up) of a level, settled aircraft of the given mass. */
    static restingAttitude(mass: number): { height: number; pitch: number } {
        const weight = mass * GRAVITY;
        const nose = -EXTENDED_Y[0] - (WHEELS[0].share * weight) / WHEELS[0].stiffness;
        const main = -EXTENDED_Y[1] - (WHEELS[1].share * weight) / WHEELS[1].stiffness;
        const pitch = Math.atan2(nose - main, WHEELS[1].z - WHEELS[0].z);
        return { height: main + WHEELS[1].z * Math.sin(pitch), pitch };
    }

    /** Height of the lowest extended wheel above the ground. */
    wheelClearance(position: Vector3, orientation: Quaternion, terrain: TerrainSampler): number {
        let clearance = Infinity;
        for (let index = 0; index < 3; index++) {
            const spec = WHEELS[index];
            this.point
                .set(spec.x, EXTENDED_Y[index], spec.z)
                .applyQuaternion(orientation)
                .add(position);
            clearance = Math.min(
                clearance,
                this.point.y - terrain.heightAt(this.point.x, this.point.z)
            );
        }
        return Math.max(0, clearance);
    }

    private readNormal(terrain: TerrainSampler, east: number, south: number): void {
        const slopeEast = terrain.heightAt(east + 0.5, south) - terrain.heightAt(east - 0.5, south);
        const slopeSouth =
            terrain.heightAt(east, south + 0.5) - terrain.heightAt(east, south - 0.5);
        this.normal.set(-slopeEast, 1, -slopeSouth).normalize();
    }

    private locate(
        local: Vector3,
        position: Vector3,
        orientation: Quaternion,
        velocity: Vector3
    ): void {
        this.arm.copy(local).applyQuaternion(orientation);
        this.point.copy(this.arm).add(position);
        this.pointVelocity.crossVectors(this.spin, this.arm).add(velocity);
    }

    private apply(force: Vector3): void {
        this.force.add(force);
        this.moment.x += this.arm.y * force.z - this.arm.z * force.y;
        this.moment.y += this.arm.z * force.x - this.arm.x * force.z;
        this.moment.z += this.arm.x * force.y - this.arm.y * force.x;
    }

    step(
        terrain: TerrainSampler,
        position: Vector3,
        orientation: Quaternion,
        velocity: Vector3,
        angularVelocity: Vector3,
        controls: ControlInputs,
        wheels: [WheelState, WheelState, WheelState],
        delta: number
    ): void {
        this.force.set(0, 0, 0);
        this.moment.set(0, 0, 0);
        this.spin.copy(angularVelocity).applyQuaternion(orientation);
        // Far above the ground nothing can touch.
        const clear = position.y - terrain.heightAt(position.x, position.z) > 7;
        for (let index = 0; index < 3; index++) {
            this.wheel(
                index,
                terrain,
                position,
                orientation,
                velocity,
                controls,
                wheels[index],
                clear,
                delta
            );
        }
        if (!clear) this.structure(terrain, position, orientation, velocity);
        if (terrain.obstacleAt(position.x, position.y, position.z)) this.crash = "obstacle";
    }

    private wheel(
        index: number,
        terrain: TerrainSampler,
        position: Vector3,
        orientation: Quaternion,
        velocity: Vector3,
        controls: ControlInputs,
        wheel: WheelState,
        clear: boolean,
        delta: number
    ): void {
        const spec = WHEELS[index];
        this.forward.set(spec.x, EXTENDED_Y[index], spec.z);
        this.locate(this.forward, position, orientation, velocity);
        const { x, z } = this.point;
        const penetration = clear ? -1 : terrain.heightAt(x, z) - this.point.y;
        if (penetration <= 0) {
            wheel.onGround = false;
            wheel.compression = wheel.load = wheel.skid = 0;
            this.deflectionForward[index] = this.deflectionSide[index] = 0;
            return;
        }
        const surface = terrain.surfaceAt(x, z);
        if (surface === "water") this.crash = "water";
        this.readNormal(terrain, x, z);
        const compression = penetration * this.normal.y;
        if (compression > 0.34) this.crash = "hardLanding";
        const closing = -this.pointVelocity.dot(this.normal);
        const bottoming = Math.max(0, compression - 0.2) * spec.stiffness * 4;
        const load = Math.max(0, spec.stiffness * compression + bottoming + spec.damping * closing);
        wheel.onGround = true;
        wheel.compression = compression;
        wheel.load = load;

        let steer = 0;
        const groundSpeed = velocity.length();
        if (spec.braked === 0) {
            const lowSpeed = Math.max(0, 1 - groundSpeed / 8);
            steer =
                controls.rudder * 10 * DEGREES +
                (controls.brakeRight - controls.brakeLeft) * 20 * DEGREES * lowSpeed;
        }
        this.forward.set(Math.sin(steer), 0, -Math.cos(steer)).applyQuaternion(orientation);
        this.forward.addScaledVector(this.normal, -this.forward.dot(this.normal)).normalize();
        this.side.crossVectors(this.forward, this.normal);
        const rollSpeed = this.pointVelocity.dot(this.forward);
        const slipSpeed = this.pointVelocity.dot(this.side);
        wheel.spinAngle = (wheel.spinAngle + (rollSpeed / WHEEL_RADIUS) * delta) % (Math.PI * 2);

        const grip = GRIP[surface];
        let brake = controls.parkingBrake ? 1 : 0;
        if (spec.braked === -1) brake = Math.max(brake, controls.brakeLeft);
        if (spec.braked === 1) brake = Math.max(brake, controls.brakeRight);
        if (spec.braked === 0) brake = 0;

        const forwardLimit = (grip.rolling + brake * grip.brake) * load;
        const sideLimit = grip.lateral * load;
        let longitudinal = this.deflectionForward[index] + rollSpeed * delta;
        let lateral = this.deflectionSide[index];
        lateral += (slipSpeed - (Math.abs(rollSpeed) * lateral) / RELAXATION_LENGTH) * delta;
        const forwardMax = forwardLimit / spec.tyreStiffness;
        const sideMax = sideLimit / spec.tyreStiffness;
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
        const circle = Math.max(grip.lateral, grip.brake) * load;
        if (total > circle && total > 0) {
            forwardForce *= circle / total;
            sideForce *= circle / total;
        }
        const sliding = Math.abs(slipSpeed) / 3 + (brake > 0.6 ? Math.abs(rollSpeed) / 40 : 0);
        wheel.skid = Math.min(1, sliding * Math.min(1, total / (circle + 1) + 0.2));

        this.contactForce
            .copy(this.normal)
            .multiplyScalar(load)
            .addScaledVector(this.forward, forwardForce)
            .addScaledVector(this.side, sideForce);
        this.apply(this.contactForce);
    }

    private structure(
        terrain: TerrainSampler,
        position: Vector3,
        orientation: Quaternion,
        velocity: Vector3
    ): void {
        for (const hard of HARD_POINTS) {
            this.locate(hard.point, position, orientation, velocity);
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
            if (hard.tolerance === 0 || closing > hard.tolerance || penetration > 0.4) {
                this.crash = hard.reason;
                continue;
            }
            const load = Math.max(0, 40000 * penetration + 4000 * closing);
            this.contactForce
                .copy(this.normal)
                .multiplyScalar(load)
                .addScaledVector(this.pointVelocity, -load * 0.05);
            this.apply(this.contactForce);
        }
    }
}
