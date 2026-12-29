/** Winch and cable: start signal, pull regulated by airspeed, release and weak link. */
import { Vector3 } from "three";
import { GRAVITY, FOOT } from "../c172-data";

export type WinchStatus = "off" | "ready" | "signal" | "pulling" | "released" | "broken";

/** Seconds between "take up slack" and full pull. */
export const SIGNAL_TIME = 3;
/** Newtons at which the weak link parts. */
export const WEAK_LINK = 7400;
/** The back releases the cable when it gets this steep, seen from the winch. */
const RELEASE_ELEVATION = (25.5 * Math.PI) / 180;
/** Tow hook in the three.js body frame. */
export const HOOK = new Vector3(0, -0.15, -0.25);

export class Winch {
    status: WinchStatus = "off";
    readonly position = new Vector3();
    /** Newtons in the cable. */
    tension = 0;
    /** Seconds since the last change of status. */
    elapsed = 0;
    /** Metres above the winch at which the cable breaks in the training exercise. */
    breakHeight: number | null = null;
    /** Height above the winch at release or break, metres; null before. */
    endHeight: number | null = null;
    /** True when the last release happened by itself. */
    automatic = false;

    reset(): void {
        this.status = "off";
        this.tension = this.elapsed = 0;
        this.breakHeight = this.endHeight = null;
    }

    place(position: Vector3): void {
        this.position.copy(position);
        this.status = "ready";
        this.elapsed = 0;
    }

    start(): boolean {
        if (this.status !== "ready") return false;
        this.status = "signal";
        this.elapsed = 0;
        return true;
    }

    release(height: number, status: "released" | "broken" = "released", automatic = false) {
        if (this.status !== "pulling" && this.status !== "signal") return false;
        this.status = status;
        this.automatic = automatic;
        this.endHeight = height - this.position.y;
        this.tension = this.elapsed = 0;
        return true;
    }

    /**
     * Writes the pull on the hook (world frame) into `force`. `knots` is the airspeed, `lift` the
     * force normal to the wing and `weight` the weight, both in newtons.
     */
    step(
        hook: Vector3,
        knots: number,
        lift: number,
        weight: number,
        delta: number,
        force: Vector3
    ): void {
        force.set(0, 0, 0);
        if (this.status === "off" || this.status === "ready") return;
        this.elapsed += delta;
        if (this.status === "signal") {
            if (this.elapsed < SIGNAL_TIME) return;
            this.status = "pulling";
            this.elapsed = 0;
        }
        if (this.status !== "pulling") return;
        const height = hook.y - this.position.y;
        const level = Math.hypot(this.position.x - hook.x, this.position.z - hook.z);
        // Gentle until the glider is well clear of the ground, then the drum gives all it has.
        const climbing = Math.max(0, Math.min(1, (height - 3) / 60));
        const highest = 4700 + 2300 * climbing;
        const wanted = 4700 + (57 - knots) * 320;
        const ramp = Math.min(1, this.elapsed / 0.8);
        this.tension = ramp * Math.max(900, Math.min(highest, wanted));
        // A normal climb needs about twice the weight in lift, because the cable pulls down too.
        const load = this.tension + 0.9 * Math.max(0, lift - 1.8 * weight);
        if (load > WEAK_LINK) {
            this.release(hook.y, "broken", true);
        } else if (this.breakHeight !== null && height > this.breakHeight) {
            this.release(hook.y, "broken", true);
        } else if (height > 30 && Math.atan2(height, level) > RELEASE_ELEVATION) {
            this.release(hook.y, "released", true);
        } else {
            force.subVectors(this.position, hook).setLength(this.tension);
        }
    }

    /** Feet above the winch now, for messages. */
    feet(altitude: number): number {
        return (altitude - this.position.y) / FOOT;
    }
}

export const weightOf = (mass: number) => mass * GRAVITY;
