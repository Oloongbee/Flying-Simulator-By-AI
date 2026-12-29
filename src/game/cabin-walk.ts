/** The captain on foot: movement on the free floor, and when leaving the seat is allowed. */
import type { AircraftState, Cabin, FloorPoint, WalkArea } from "../core/types";
import type { KeySource } from "../input/pilot";
import { FEET_PER_METRE } from "./runway";

const EYE_HEIGHT = 1.66;
/** Metres per second. */
const WALK = 1.5;
const HURRY = 2.8;
/** How far off an opening may be while the walker is still steered into it. */
const FUNNEL = 0.6;
const TURN_RATE = 1.9;
const SEAT_REACH = 0.7;

export const NO_KEYS: KeySource = { held: new Set<string>(), axis: () => 0 };

const inside = (area: WalkArea, x: number, z: number) =>
    x >= area.left && x <= area.right && z >= area.front && z <= area.aft;

export class CabinWalker {
    readonly position: FloorPoint;
    private forwardSpeed = 0;
    private sideSpeed = 0;
    private stride = 0;

    constructor(private readonly cabin: Cabin) {
        this.position = { ...cabin.seat };
    }

    /** Eye height in the body frame, with a slight bob while walking. */
    get eyeHeight(): number {
        const pace = Math.min(1, Math.hypot(this.forwardSpeed, this.sideSpeed) / WALK);
        return this.cabin.floor + EYE_HEIGHT + Math.sin(this.stride * 8.4) * 0.014 * pace;
    }

    get atSeat(): boolean {
        const { seat } = this.cabin;
        return Math.hypot(this.position.x - seat.x, this.position.z - seat.z) < SEAT_REACH;
    }

    get placeName(): string {
        return this.cabin.placeName(this.position);
    }

    /** `yaw` is the direction of view: 0 looks at the nose, positive to the left. */
    update(delta: number, keys: KeySource, yaw: number): void {
        const axis = (positive: string[], negative: string[]) =>
            Number(positive.some((key) => keys.held.has(key))) -
            Number(negative.some((key) => keys.held.has(key)));
        const forward = axis(["KeyW", "ArrowUp"], ["KeyS", "ArrowDown"]);
        const side = axis(["KeyD"], ["KeyA"]);
        const hurry = keys.held.has("ShiftLeft") || keys.held.has("ShiftRight");
        const speed = (hurry ? HURRY : WALK) / Math.max(1, Math.hypot(forward, side));
        const blend = 1 - Math.exp(-delta * 10);
        this.forwardSpeed += (forward * speed - this.forwardSpeed) * blend;
        this.sideSpeed += (side * speed - this.sideSpeed) * blend;
        const sine = Math.sin(yaw);
        const cosine = Math.cos(yaw);
        const before = { ...this.position };
        this.move(
            (this.sideSpeed * cosine - this.forwardSpeed * sine) * delta,
            (-this.sideSpeed * sine - this.forwardSpeed * cosine) * delta
        );
        this.stride += Math.hypot(this.position.x - before.x, this.position.z - before.z);
    }

    private free(x: number, z: number): boolean {
        return this.cabin.areas.some((area) => inside(area, x, z));
    }

    private move(dx: number, dz: number): void {
        const { position } = this;
        if (this.free(position.x + dx, position.z)) position.x += dx;
        if (this.free(position.x, position.z + dz)) position.z += dz;
        else if (Math.abs(dz) > Math.abs(dx) * 0.5) this.funnel(dz);
    }

    /** Walking against a wall next to an opening slides towards the opening. */
    private funnel(dz: number): void {
        const { position } = this;
        const z = position.z + dz;
        let best = Infinity;
        for (const area of this.cabin.areas) {
            if (z < area.front || z > area.aft) continue;
            const wanted = Math.max(area.left, Math.min(area.right, position.x));
            if (Math.abs(wanted - position.x) < Math.abs(best)) best = wanted - position.x;
        }
        if (Math.abs(best) > FUNNEL) return;
        const step = Math.sign(best) * Math.min(Math.abs(best), Math.abs(dz) * 0.8);
        if (this.free(position.x + step, position.z)) position.x += step;
    }
}

/** Degrees of head turn from the arrow keys, as radians for this step. */
export function turnStep(delta: number, keys: KeySource): number {
    return keys.axis("ArrowLeft", "ArrowRight") * TURN_RATE * delta;
}

export interface Unattended {
    state: Pick<
        AircraftState,
        "crashed" | "onGround" | "groundSpeed" | "heightAboveGround" | "verticalSpeed"
    >;
    autopilot: boolean;
    parkingBrake: boolean;
    engineFailed: boolean;
}

/** Why the captain has to stay seated, or null when the seat may be left. */
export function stayReason(flight: Unattended): string | null {
    const { state, autopilot, parkingBrake } = flight;
    if (state.crashed) return "现在不能离开座位";
    if (state.onGround) {
        const parked = state.groundSpeed < 0.5 && parkingBrake;
        return parked ? null : "先停稳并拉上停机刹车（B），再离开座位";
    }
    if (!autopilot) return "先按 Z 接通自动驾驶，再离开座位";
    return state.heightAboveGround * FEET_PER_METRE < 1000 ? "离地太低，爬高后再离开座位" : null;
}

/** Calls the captain back when nobody can leave the aircraft to itself any more. */
export function returnCall(flight: Unattended): string {
    const { state, autopilot, parkingBrake, engineFailed } = flight;
    if (state.onGround) {
        return state.groundSpeed < 0.5 && parkingBrake ? "" : "飞机在动，没有人操纵：按 5 回驾驶座";
    }
    if (!autopilot) return "自动驾驶已断开，没有人操纵：按 5 回驾驶座";
    if (engineFailed) return "发动机停车：按 5 回驾驶座";
    const height = state.heightAboveGround * FEET_PER_METRE;
    if (height < 2000 && state.verticalSpeed < -1) return "快落地了：按 5 回驾驶座";
    return "";
}
