/** Nose and main wheel in line, tail skid, sliding wing tips and the fragile rest. */
import { Quaternion, Vector3 } from "three";
import type { ControlInputs, CrashReason, TerrainSampler, WheelState } from "../../core/types";
import type { GroundContacts } from "../airframe";

interface Contact {
    point: Vector3;
    stiffness: number;
    damping: number;
    /** Sliding friction along and across; wheels roll along. */
    along: number;
    across: number;
    braked: boolean;
    reason: CrashReason;
    /** Ground speed (m/s) and closing speed the part survives. */
    maximumSpeed: number;
    maximumSink: number;
    /** Index into `state.wheels`, or -1 for a part that is not a wheel. */
    wheel: number;
}

const contact = (
    [x, y, z]: [number, number, number],
    stiffness: number,
    values: Partial<Contact> = {}
): Contact => ({
    point: new Vector3(x, y, z),
    stiffness,
    damping: stiffness * 0.09,
    along: 0.3,
    across: 0.3,
    braked: false,
    reason: "terrain",
    maximumSpeed: 60,
    maximumSink: 2,
    wheel: -1,
    ...values,
});

const NOSE = contact([0, -0.771, -1.7], 20000, {
    along: 0.025,
    across: 0.6,
    maximumSink: 6,
    wheel: 0,
});
const MAIN = contact([0, -0.847, 0.15], 50000, {
    along: 0.025,
    across: 0.6,
    braked: true,
    maximumSink: 6,
    wheel: 1,
});
const TAIL = contact([0, 0.12, 5.1], 25000, { along: 0.2, across: 0.4, maximumSink: 3 });
const TIP = { maximumSpeed: 14, maximumSink: 2.5, reason: "wingStrike" as const };
const fragile = { maximumSink: 0.8, maximumSpeed: 8 };
const CONTACTS: Contact[] = [
    NOSE,
    MAIN,
    TAIL,
    contact([-8.5, 0.45, 0.3], 9000, TIP),
    contact([8.5, 0.45, 0.3], 9000, TIP),
    contact([0, -0.45, -2.85], 30000, fragile),
    contact([0, 0.75, -1.1], 30000, { maximumSink: 0, maximumSpeed: 0 }),
    contact([0, 1.05, 5.4], 30000, fragile),
];
const BRAKE_FRICTION = 0.4;

export class GliderGear implements GroundContacts {
    /** World frame. */
    readonly force = new Vector3();
    readonly moment = new Vector3();
    crash: CrashReason | null = null;
    private readonly arm = new Vector3();
    private readonly point = new Vector3();
    private readonly velocity = new Vector3();
    private readonly spin = new Vector3();
    private readonly forward = new Vector3();
    private readonly side = new Vector3();
    private readonly contactForce = new Vector3();
    private readonly lever = new Vector3();
    private readonly up = new Vector3(0, 1, 0);

    reset(): void {
        this.force.set(0, 0, 0);
        this.moment.set(0, 0, 0);
        this.crash = null;
    }

    static restingAttitude(): { height: number; pitch: number } {
        return { height: 0.75, pitch: 0 };
    }

    clearance(position: Vector3, orientation: Quaternion, terrain: TerrainSampler): number {
        let lowest = Infinity;
        for (const part of [NOSE, MAIN, TAIL]) {
            this.point.copy(part.point).applyQuaternion(orientation).add(position);
            const ground = terrain.heightAt(this.point.x, this.point.z);
            lowest = Math.min(lowest, this.point.y - ground);
        }
        return Math.max(0, lowest);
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
        for (const wheel of wheels) {
            wheel.onGround = false;
            wheel.compression = wheel.load = wheel.skid = 0;
        }
        if (terrain.obstacleAt(position.x, position.y, position.z)) this.crash = "obstacle";
        if (position.y - terrain.heightAt(position.x, position.z) > 12) return;
        this.spin.copy(angularVelocity).applyQuaternion(orientation);
        for (const part of CONTACTS) {
            this.arm.copy(part.point).applyQuaternion(orientation);
            this.point.copy(this.arm).add(position);
            const { x, y, z } = this.point;
            const depth = terrain.heightAt(x, z) - y;
            if (depth <= 0) continue;
            if (terrain.surfaceAt(x, z) === "water") this.crash = "water";
            if (terrain.obstacleAt(x, y, z)) this.crash = "obstacle";
            this.velocity.crossVectors(this.spin, this.arm).add(velocity);
            const closing = -this.velocity.y;
            const groundSpeed = Math.hypot(velocity.x, velocity.z);
            if (part.wheel < 0) {
                const limit = part.maximumSink;
                if (limit === 0 || closing > limit || groundSpeed > part.maximumSpeed) {
                    this.crash = part.reason;
                }
            } else if (depth > 0.4) {
                this.crash = "hardLanding";
            }
            const load = Math.max(0, part.stiffness * depth + part.damping * closing);
            this.forward.set(0, 0, -1).applyQuaternion(orientation).setY(0).normalize();
            this.side.crossVectors(this.forward, this.up);
            const rolling = this.velocity.dot(this.forward);
            const slipping = this.velocity.dot(this.side);
            const brake = part.braked ? Math.max(controls.brakeLeft, controls.brakeRight) : 0;
            const along = (part.along + brake * BRAKE_FRICTION) * load;
            const forwardForce = -along * Math.max(-1, Math.min(1, rolling / 0.3));
            const sideForce = -part.across * load * Math.max(-1, Math.min(1, slipping / 0.8));
            this.contactForce
                .copy(this.up)
                .multiplyScalar(load)
                .addScaledVector(this.forward, forwardForce);
            this.force.add(this.contactForce);
            this.moment.add(this.lever.crossVectors(this.arm, this.contactForce));
            // Side friction acts at the height of the CG: it steers but never rolls the glider.
            this.contactForce.copy(this.side).multiplyScalar(sideForce);
            this.force.add(this.contactForce);
            this.arm.y = 0;
            this.moment.add(this.lever.crossVectors(this.arm, this.contactForce));
            if (part.wheel >= 0) {
                for (const index of part.wheel === 0 ? [0] : [1, 2]) {
                    const wheel = wheels[index];
                    wheel.onGround = true;
                    wheel.compression = depth;
                    wheel.load = load / (part.wheel === 0 ? 1 : 2);
                    wheel.spinAngle = (wheel.spinAngle + (rolling / 0.18) * delta) % (Math.PI * 2);
                }
            }
        }
    }
}
