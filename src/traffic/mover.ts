/** One scripted aircraft: from the stand into the air, or from the approach to the stand. */
import { AIRCRAFT_SPECS } from "../core/aircraft-specs";
import type { AircraftId, AircraftSpec, RunwayEnd } from "../core/types";
import { isJet } from "../game/aircraft-profile";
import { pointOnRunway } from "../game/runway";
import type { Corner } from "../route/geometry";
import { groundRoutes, type FieldPlan, type Stand } from "./field-plan";
import { Figure } from "./pose";
import { Track } from "./track";

const KNOT = 0.514444;
const GRAVITY = 9.81;
const DEGREES = Math.PI / 180;
const GLIDE = Math.tan(3 * DEGREES);
/** Metres per second on taxiways, in their turns, and when pushed back. */
const TAXI = { straight: 12, turn: 6, push: 2.4, leave: 9 };
const TAXI_BRAKE = 0.7;
/** Seconds to start the engines after the push. */
const START_ENGINES = 18;
/** Metres past the far end where departures turn away, and how far they then go. */
const STRAIGHT_OUT = 4500;
const FAR = 20000;
/** Metres of height kept over hills. */
const CLEARANCE = 170;

export type Leg = "parked" | "push" | "out" | "in" | "away" | "gone";

export interface MoverPlan {
    plan: FieldPlan;
    stand: Stand;
    end: RunwayEnd;
    type: AircraftId;
    callsign: string;
    /** Side of the runway where the traffic turns, as `cross`. */
    side: 1 | -1;
    heightAt(east: number, south: number): number;
}

const approach = (value: number, target: number, step: number): number =>
    value + Math.max(-step, Math.min(step, target - value));

export class Mover {
    leg: Leg = "parked";
    readonly figure: Figure;
    readonly spec: AircraftSpec;
    /** Distance along the present track. */
    distance = 0;
    speed = 0;
    height = 0;
    /** Set by the tower: may cross the hold line. */
    cleared = false;
    /** Something is in the way on the taxiway. */
    blocked = false;
    /** Seconds since the leg began. */
    age = 0;
    private track: Track;
    private hold = 0;
    /** Aligned with the runway; or for arrivals: touchdown, end of the braking, clear of the runway. */
    private marks = { aligned: 0, touch: 0, exit: 0, clear: 0 };
    private pitch = 0;
    private bank = 0;
    private gamma = 0;
    private gear = 1;
    private flaps = 0;
    private power = 0;
    private readonly jet: boolean;

    constructor(readonly setup: MoverPlan) {
        this.figure = new Figure(setup.type);
        this.spec = AIRCRAFT_SPECS[setup.type];
        this.jet = isJet(this.spec);
        const { into } = this.routes();
        this.track = new Track(into);
        this.park();
    }

    get type(): AircraftId {
        return this.setup.type;
    }

    get callsign(): string {
        return this.setup.callsign;
    }

    get state() {
        return this.figure.state;
    }

    /** Waits at the hold line for the tower. */
    get holding(): boolean {
        return this.leg === "out" && !this.cleared && this.hold - this.distance < 2;
    }

    /** On the way from the stand to the hold line. */
    get leaving(): boolean {
        return this.leg === "push" || (this.leg === "out" && this.distance < this.hold - 2);
    }

    get inbound(): boolean {
        return this.leg === "in" && this.distance < this.marks.touch;
    }

    /** Off the runway after a landing and on the way to the stand. */
    get vacated(): boolean {
        return this.leg === "in" && this.distance > this.marks.clear;
    }

    /** Occupies the runway, from the hold line or the touchdown on. */
    get onRunway(): boolean {
        if (this.leg === "out") {
            return this.cleared && this.distance > this.hold && this.height < 60;
        }
        return this.leg === "in" && !this.inbound && !this.vacated;
    }

    /** Metres to the touchdown. */
    get toTouchdown(): number {
        return this.leg === "in" ? this.marks.touch - this.distance : Infinity;
    }

    /** Seconds to the touchdown. */
    get eta(): number {
        return this.toTouchdown / Math.max(20, this.speed);
    }

    /** Leaves the stand. */
    depart(): void {
        const { push } = this.routes();
        this.age = 0;
        if (push.length === 0) {
            this.taxiOut();
            return;
        }
        this.leg = "push";
        this.track = new Track(push);
        this.distance = 0;
    }

    /** Appears at the hold line, or in the air `beyond` metres after it. */
    beginOut(beyond = 0): void {
        this.taxiOut();
        this.distance = this.hold;
        if (beyond > 0) {
            this.cleared = true;
            this.distance += beyond;
            this.speed = this.climbSpeed;
            this.gamma = this.climbAngle;
            this.height = Math.max(0, beyond - 2000) * Math.tan(this.climbAngle * DEGREES);
            this.gear = this.spec.retractableGear && this.height > 60 ? 0 : 1;
            this.power = 0.9;
        }
        this.write(0);
    }

    /** Appears on the approach, `share` of the way from its beginning to the touchdown. */
    beginIn(share = 0): void {
        const { into } = this.routes();
        const { setup, jet } = this;
        const { end, side } = setup;
        const [final, wide, radius] = jet ? [9000, 6500, 1900] : [3600, 2600, 520];
        const at = (along: number, cross: number, corner: number): Corner => {
            const { x, z } = pointOnRunway(end, along, cross, 0);
            return { east: x, south: z, radius: corner };
        };
        this.track = new Track([at(-final, side * wide, 0), at(-final, 0, radius), ...into]);
        const touchAlong = jet ? 420 : 220;
        const exit = this.track.distanceOf(2);
        const turnOff = setup.plan.runwayRadius * (Math.PI / 2);
        const exitAlong = this.exitAlong();
        const straight = exitAlong - setup.plan.runwayRadius - touchAlong;
        this.marks.exit = exit - turnOff;
        this.marks.touch = this.marks.exit - straight;
        this.marks.clear = this.track.distanceOf(3);
        this.leg = "in";
        this.age = 0;
        this.cleared = false;
        this.distance = this.marks.touch * share;
        this.speed = this.approachSpeed(this.toTouchdown);
        this.height = this.glideHeight();
        this.power = 0.35;
        this.write(0);
    }

    /** Appears on the taxiway after the landing. */
    beginVacated(): void {
        this.beginIn();
        this.distance = this.marks.clear + 5;
        this.height = this.gamma = this.bank = this.pitch = 0;
        this.gear = 1;
        this.speed = TAXI.straight;
        this.write(0);
    }

    /** Breaks off the approach. */
    goAround(): void {
        const { end, side, plan } = this.setup;
        const { east, south } = this.track.at(this.distance);
        const far = plan.airport.runwayLength + STRAIGHT_OUT;
        const corners = this.awayCorners(far, side);
        this.track = new Track([{ east, south, radius: 0 }, ...corners]);
        const { x, z } = pointOnRunway(end, 0, 0, 0);
        // Still on the base leg: straight on instead, without joining the runway direction.
        const lined = Math.hypot(east - x, south - z) < 9000 && this.bank < 5;
        if (!lined) this.track = new Track([{ east, south, radius: 0 }, corners[1]]);
        this.leg = "away";
        this.distance = this.age = 0;
    }

    update(delta: number): void {
        this.age += delta;
        if (this.leg === "parked" || this.leg === "gone") return;
        if (this.leg === "push") this.push(delta);
        else if (this.leg === "in") this.arrive(delta);
        else this.leave(delta);
        this.distance += this.speed * delta;
        if (this.distance >= this.track.length) this.finish();
        this.write(delta);
    }

    private routes() {
        const { plan, stand, end } = this.setup;
        return groundRoutes(plan, stand, end);
    }

    private exitAlong(): number {
        const { plan, end } = this.setup;
        const half = plan.airport.runwayLength / 2;
        return end === plan.airport.ends[0] ? half + plan.exit : half - plan.exit;
    }

    private awayCorners(far: number, side: number): Corner[] {
        const { end } = this.setup;
        const turn = pointOnRunway(end, far, 0, 0);
        const last = pointOnRunway(end, far, side * FAR, 0);
        return [
            { east: turn.x, south: turn.z, radius: this.jet ? 2300 : 700 },
            { east: last.x, south: last.z, radius: 0 },
        ];
    }

    private taxiOut(): void {
        const { out } = this.routes();
        const { side, plan } = this.setup;
        const far = plan.airport.runwayLength + STRAIGHT_OUT;
        this.track = new Track([...out, ...this.awayCorners(far, side)]);
        this.hold = this.track.distanceOf(out.length - 2);
        this.marks.aligned = this.track.distanceOf(out.length - 1);
        this.leg = "out";
        this.cleared = false;
        this.distance = this.age = 0;
    }

    private park(): void {
        this.leg = "parked";
        this.distance = this.track.length;
        this.speed = this.height = this.pitch = this.bank = this.power = this.flaps = 0;
        this.gear = 1;
        this.age = 0;
        this.write(0);
    }

    private finish(): void {
        if (this.leg === "push") {
            this.distance = this.track.length;
            this.speed = 0;
            if (this.age > this.track.length / TAXI.push + START_ENGINES) this.taxiOut();
        } else if (this.leg === "in") {
            this.park();
        } else {
            this.leg = "gone";
        }
    }

    private push(delta: number): void {
        const left = this.track.length - this.distance;
        this.speed = approach(this.speed, this.blocked ? 0 : TAXI.push, 0.3 * delta);
        if (left < 0.1) this.speed = 0.1;
    }

    /** Speed on the ground for the turns ahead and the place to stop at. */
    private taxiSpeed(stop: number, delta: number): number {
        const brake = (left: number) => Math.sqrt(2 * TAXI_BRAKE * Math.max(0, left));
        let wanted = this.blocked ? 0 : TAXI.straight;
        for (const look of [0, 15, 30, 45]) {
            const { curvature } = this.track.at(this.distance + look);
            if (curvature !== 0) wanted = Math.min(wanted, Math.hypot(TAXI.turn, brake(look)));
        }
        wanted = Math.min(wanted, brake(stop - this.distance));
        this.power = this.speed < wanted - 0.5 ? 0.12 : 0.03;
        const change = this.speed > wanted ? 2 : 0.6;
        const next = approach(this.speed, wanted, change * delta);
        // The last centimetres would take for ever.
        return stop - this.distance < 1 && !this.blocked ? Math.max(0.3, next) : next;
    }

    private get climbSpeed(): number {
        return (this.spec.speeds.initialClimb + (this.jet ? 12 : 0)) * KNOT;
    }

    private get climbAngle(): number {
        return this.jet ? 7.5 : 4.5;
    }

    private leave(delta: number): void {
        const { spec, marks } = this;
        const { takeoff } = spec.flaps;
        if (this.leg === "out" && this.distance < marks.aligned) {
            this.flaps = approach(this.flaps, takeoff, 2 * delta);
            const stop = this.cleared ? Infinity : this.hold;
            this.speed = this.distance >= stop ? 0 : this.taxiSpeed(stop, delta);
            return;
        }
        const airborne = this.height > 0;
        this.power = approach(this.power, 0.95, 0.35 * delta);
        const top = this.climbSpeed * (this.height > 500 ? 1.2 : 1);
        const gain = airborne ? 0.8 : 2.2 * Math.min(1, this.power + 0.05);
        this.speed = approach(this.speed, top, gain * delta);
        const ceiling = this.jet ? 1500 : 500;
        const rotated = this.speed > spec.speeds.rotate * KNOT || airborne;
        const target = rotated && this.height < ceiling ? this.climbAngle : 0;
        this.gamma = approach(this.gamma, target, 1.6 * delta);
        this.height += this.speed * Math.tan(this.gamma * DEGREES) * delta;
        const over = this.overGround(CLEARANCE);
        if (this.height > 100 && this.height < over) this.height += Math.min(over, 9 * delta);
        const lift = rotated ? (this.jet ? 6 : 4) : 0;
        this.pitch = approach(this.pitch, this.gamma + lift, 2.6 * delta);
        if (this.height > 60 && spec.retractableGear)
            this.gear = Math.max(0, this.gear - delta / 9);
        if (this.height > 250) this.flaps = approach(this.flaps, 0, 1.5 * delta);
    }

    private arrive(delta: number): void {
        const { spec, marks } = this;
        const left = this.toTouchdown;
        if (left > 0) {
            this.speed = approach(this.speed, this.approachSpeed(left), 0.9 * delta);
            const before = this.height;
            const wanted = this.glideHeight();
            this.height = left < 2500 ? wanted : approach(before, wanted, 9 * delta);
            this.gamma =
                Math.atan2(this.height - before, Math.max(0.1, this.speed * delta)) / DEGREES;
            this.pitch = approach(this.pitch, this.gamma + (this.jet ? 6 : 4), 2 * delta);
            const { pattern, landing } = spec.flaps;
            this.flaps = approach(this.flaps, left < 7000 ? landing : pattern, 2 * delta);
            const down = !spec.retractableGear || left < 6000;
            this.gear = approach(this.gear, down ? 1 : 0, delta / 9);
            this.power = this.height < 10 ? 0.05 : 0.35;
            return;
        }
        this.height = this.gamma = 0;
        this.pitch = approach(this.pitch, 0, 1.6 * delta);
        if (this.distance < marks.exit) {
            const room = Math.max(1, marks.exit - this.distance);
            const braking = Math.max(0, (this.speed ** 2 - TAXI.leave ** 2) / (2 * room));
            this.speed = Math.max(TAXI.leave, this.speed - braking * delta);
            this.power = 0.05;
            return;
        }
        this.flaps = approach(this.flaps, 0, 2 * delta);
        this.speed = this.taxiSpeed(this.track.length, delta);
    }

    private approachSpeed(left: number): number {
        const { final, pattern } = this.spec.speeds;
        const share = Math.max(0, Math.min(1, (left - 4000) / 5000));
        return (final + (Math.min(pattern, final * 1.35) - final) * share) * KNOT;
    }

    /** Height of the approach above the runway, with a flare at its end. */
    private glideHeight(): number {
        const left = Math.max(0, this.toTouchdown);
        const flare = this.jet ? 420 : 160;
        const glide =
            left < flare ? (GLIDE * left * left) / (2 * flare) : GLIDE * (left - flare / 2);
        const top = Math.min(glide, this.jet ? 750 : 320);
        return left < 2500 ? top : Math.max(top, this.overGround(CLEARANCE));
    }

    /** `clearance` over the ground below, as a height above the airport. */
    private overGround(clearance: number): number {
        const { east, south } = this.track.at(this.distance);
        const { heightAt, plan } = this.setup;
        const ground = heightAt(east, south);
        return ground > plan.airport.elevation + 20
            ? ground - plan.airport.elevation + clearance
            : 0;
    }

    private write(delta: number): void {
        const { east, south, heading, curvature } = this.track.at(this.distance);
        const airborne = this.height > 3;
        const wanted = airborne ? Math.atan((this.speed ** 2 * curvature) / GRAVITY) / DEGREES : 0;
        this.bank = delta > 0 ? approach(this.bank, wanted, 5 * delta) : wanted;
        const backwards = this.leg === "push";
        const parked = this.leg === "parked";
        const rolling = this.leg === "in" && !this.inbound && this.distance < this.marks.exit;
        this.figure.write(
            {
                east,
                south,
                ground: this.setup.plan.airport.elevation,
                height: this.height,
                heading: heading + (backwards ? 180 : 0),
                pitch: this.pitch,
                bank: this.bank,
                speed: backwards ? -this.speed : this.speed,
                climb: this.speed * Math.tan(this.gamma * DEGREES),
                power: this.power,
                flaps: this.flaps,
                gear: this.gear,
                spoilers: rolling && this.spec.speedBrake ? 1 : 0,
                running: !parked && (!backwards || this.age > 40),
                active: this.onRunway || airborne,
            },
            delta
        );
    }
}
