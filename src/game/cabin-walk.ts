/** The captain on foot: movement on the free floor, and when leaving the seat is allowed. */
import type { AircraftState, Cabin, FloorPoint, PassengerSeat, WalkArea } from "../core/types";
import type { KeySource } from "../input/pilot";
import { FEET_PER_METRE } from "./runway";

const EYE = { standing: 1.66, crouched: 0.92, seated: 1.2 };
/** Metres per second. */
const WALK = 1.5;
const HURRY = 2.8;
const CREEP = 0.7;
/** How far off an opening may be while the walker is still steered into it. */
const FUNNEL = 0.6;
/** Largest change of floor height in one step. */
const STEP_UP = 0.25;
const TURN_RATE = 1.9;
const SEAT_REACH = 0.7;
/** Passenger seats within this distance across and along the aisle can be taken. */
const REACH = { across: 1.75, along: 0.9 };
/** Largest angle between the line of sight and the seat, as a cosine. */
const LOOKING_AT = Math.cos(1.1);
/** Seconds to sit down or get up. */
const SETTLE = 0.7;

export const NO_KEYS: KeySource = { held: new Set<string>(), axis: () => 0 };

/** Direction of view in the body frame: yaw 0 looks at the nose, positive to the left. */
export interface Gaze {
    yaw: number;
    pitch: number;
}

function ease(progress: number): number {
    const part = Math.max(0, Math.min(1, progress));
    return part * part * (3 - 2 * part);
}

const within = (area: WalkArea, x: number, z: number) =>
    x >= area.left && x <= area.right && z >= area.front && z <= area.aft;

function floorOf(area: WalkArea, z: number): number {
    const { floor, aftFloor = floor, front, aft } = area;
    return aftFloor === floor ? floor : floor + ((aftFloor - floor) * (z - front)) / (aft - front);
}

export class CabinWalker {
    readonly position: FloorPoint;
    crouched = false;
    /** The passenger seat the captain sits in. */
    seat: PassengerSeat | null = null;
    /** Where the eyes are; follows the position smoothly on stairs and when sitting down. */
    readonly eye: FloorPoint;
    private lastSeat: PassengerSeat | null = null;
    /** 0 on foot, 1 seated. */
    private settled = 0;
    private eyeHeight = EYE.standing;
    private floorHeight: number;
    private forwardSpeed = 0;
    private sideSpeed = 0;
    private stride = 0;

    constructor(private readonly cabin: Cabin) {
        this.position = { ...cabin.seat };
        this.floorHeight = cabin.seat.y;
        this.eye = { ...cabin.seat, y: cabin.seat.y + EYE.standing };
    }

    get atSeat(): boolean {
        const { seat } = this.cabin;
        const { x, y, z } = this.position;
        return !this.seat && Math.hypot(x - seat.x, y - seat.y, z - seat.z) < SEAT_REACH;
    }

    get placeName(): string {
        return this.seat ? `${this.seat.label} 座位` : this.cabin.placeName(this.position);
    }

    /** The free passenger seat in reach that the captain looks at. */
    seatInView({ yaw, pitch }: Gaze): PassengerSeat | null {
        if (this.seat || this.settled > 0) return null;
        const { x, y, z } = this.position;
        const look = [
            -Math.sin(yaw) * Math.cos(pitch),
            Math.sin(pitch),
            -Math.cos(yaw) * Math.cos(pitch),
        ];
        let best: PassengerSeat | null = null;
        let closest = LOOKING_AT;
        for (const seat of this.cabin.freeSeats) {
            const [dx, dz] = [seat.x - x, seat.z - z];
            if (Math.abs(seat.y - y) > 0.1) continue;
            if (Math.abs(dx) > REACH.across || Math.abs(dz) > REACH.along) continue;
            // Aim at the middle of the backrest.
            const dy = 0.7 - this.eyeHeight;
            const cosine = (dx * look[0] + dy * look[1] + dz * look[2]) / Math.hypot(dx, dy, dz);
            if (cosine <= closest) continue;
            closest = cosine;
            best = seat;
        }
        return best;
    }

    sitDown(seat: PassengerSeat): void {
        this.seat = this.lastSeat = seat;
        this.crouched = false;
        this.forwardSpeed = this.sideSpeed = 0;
    }

    /** Back to the spot in the aisle from where the seat was taken. */
    getUp(): void {
        this.seat = null;
    }

    update(delta: number, keys: KeySource, yaw: number): void {
        const step = delta / SETTLE;
        this.settled = Math.max(0, Math.min(1, this.settled + (this.seat ? step : -step)));
        if (!this.seat && this.settled === 0) this.walk(delta, keys, yaw);
        this.moveEye(delta);
    }

    private walk(delta: number, keys: KeySource, yaw: number): void {
        const axis = (positive: string[], negative: string[]) =>
            Number(positive.some((key) => keys.held.has(key))) -
            Number(negative.some((key) => keys.held.has(key)));
        const forward = axis(["KeyW", "ArrowUp"], ["KeyS", "ArrowDown"]);
        const side = axis(["KeyD"], ["KeyA"]);
        const hurry = keys.held.has("ShiftLeft") || keys.held.has("ShiftRight");
        const pace = this.crouched ? CREEP : hurry ? HURRY : WALK;
        const speed = pace / Math.max(1, Math.hypot(forward, side));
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

    private moveEye(delta: number): void {
        const { position, eye, lastSeat } = this;
        const height = this.crouched ? EYE.crouched : EYE.standing;
        this.eyeHeight += (height - this.eyeHeight) * (1 - Math.exp(-delta * 8));
        this.floorHeight += (position.y - this.floorHeight) * (1 - Math.exp(-delta * 14));
        const pace = Math.min(1, Math.hypot(this.forwardSpeed, this.sideSpeed) / WALK);
        const bob = Math.sin(this.stride * 8.4) * 0.014 * pace;
        eye.x = position.x;
        eye.y = this.floorHeight + this.eyeHeight + bob;
        eye.z = position.z;
        if (!lastSeat || this.settled === 0) return;
        // First across at standing height, over the heads of the neighbours, then down.
        const across = ease(this.settled / 0.7);
        const down = ease((this.settled - 0.4) / 0.6);
        eye.x += (lastSeat.x - eye.x) * across;
        eye.y += (lastSeat.y + EYE.seated - eye.y) * down;
        eye.z += (lastSeat.z + 0.05 - eye.z) * across;
    }

    /** Height of the floor at a point that can be reached from the present one, or null. */
    private floorAt(x: number, z: number): number | null {
        for (const area of this.cabin.areas) {
            if (!within(area, x, z)) continue;
            const floor = floorOf(area, z);
            if (Math.abs(floor - this.position.y) < STEP_UP) return floor;
        }
        return null;
    }

    private step(x: number, z: number): boolean {
        const floor = this.floorAt(x, z);
        if (floor === null) return false;
        this.position.x = x;
        this.position.y = floor;
        this.position.z = z;
        return true;
    }

    private move(dx: number, dz: number): void {
        const { position } = this;
        this.step(position.x + dx, position.z);
        if (this.step(position.x, position.z + dz)) return;
        if (Math.abs(dz) > Math.abs(dx) * 0.5) this.funnel(dz);
    }

    /** Walking against a wall next to an opening slides towards the opening. */
    private funnel(dz: number): void {
        const { position } = this;
        const z = position.z + dz;
        let best = Infinity;
        for (const area of this.cabin.areas) {
            if (z < area.front || z > area.aft) continue;
            if (Math.abs(floorOf(area, z) - position.y) > STEP_UP) continue;
            const wanted = Math.max(area.left, Math.min(area.right, position.x));
            if (Math.abs(wanted - position.x) < Math.abs(best)) best = wanted - position.x;
        }
        if (Math.abs(best) > FUNNEL) return;
        const slide = Math.sign(best) * Math.min(Math.abs(best), Math.abs(dz) * 0.8);
        this.step(position.x + slide, position.z);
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
