/** Where the aircraft is on its route, and the heading and altitude that keep it there. */
import type { AircraftSpec, AircraftState } from "../core/types";
import { ahead, bearingTo, distanceTo, wrapDegrees } from "./geometry";
import type { GroundPoint } from "./geometry";
import { circlingRadius, courseAt, descentAltitude, turnBetween, type Route } from "./planner";

const DEGREES = Math.PI / 180;
const GRAVITY = 9.81;
/** Seconds the aim point runs ahead of the aircraft. */
const LOOK_AHEAD = 9;
/** Bank the autopilot flies per degree of heading error. */
const BANK_PER_DEGREE = 1.5;
/** Points searched ahead for the closest one, so a path crossing itself does not skip a loop. */
const WINDOW = 24;

export class RouteTracker {
    /** Metres flown along the path, and metres beside it. */
    flown = 0;
    offset = 0;
    circling = false;
    private index = 0;

    constructor(
        readonly route: Route,
        private readonly spec: AircraftSpec
    ) {}

    /** Metres to the entry of the approach or to the chosen point. */
    get toEntry(): number {
        return Math.max(0, this.route.entry - this.flown);
    }

    get left(): number {
        return Math.max(0, this.route.length - this.flown);
    }

    update(state: AircraftState): void {
        const { points } = this.route;
        const place = { east: state.position.x, south: state.position.z };
        const last = Math.min(points.length - 1, this.index + WINDOW);
        let nearest = Infinity;
        for (let index = this.index; index <= last; index++) {
            const range = distanceTo(place, points[index]);
            if (range >= nearest) continue;
            nearest = range;
            this.index = index;
        }
        const course = courseAt(points, this.index);
        const bearing = bearingTo(points[this.index], place);
        const along = Math.cos((bearing - course) * DEGREES) * nearest;
        this.flown = points[this.index].distance + along;
        this.offset = Math.abs(Math.sin((bearing - course) * DEGREES) * nearest);
        if (!this.route.target && this.left < circlingRadius(this.spec) * 2) this.circling = true;
    }

    /** Heading that follows the path in the wind, degrees. */
    heading(state: AircraftState): number {
        const speed = Math.max(state.groundSpeed * 0.5144, 25);
        const drift = wrapDegrees(state.heading - state.track);
        const place = { east: state.position.x, south: state.position.z };
        if (this.circling) return this.circle(place, speed) + drift;
        const { points } = this.route;
        const reach = speed * LOOK_AHEAD;
        const spacing = this.route.length / (points.length - 1);
        const steps = Math.max(1, Math.round(reach / spacing));
        const aim = Math.min(points.length - 1, this.index + steps);
        let target: GroundPoint = points[aim];
        const beyond = reach - (points[aim].distance - this.flown);
        // Past the end the last leg goes on.
        if (beyond > spacing) target = ahead(target, courseAt(points, aim), beyond);
        // Bank for the bend itself, less what the aim point already asks for.
        const middle = Math.min(points.length - 1, this.index + Math.round(steps / 2));
        const bend = turnBetween(courseAt(points, this.index), courseAt(points, aim));
        const curvature = aim > this.index ? (bend * DEGREES) / reach : 0;
        const bank = Math.atan((speed * speed * curvature) / GRAVITY) / DEGREES;
        const feed = middle > this.index ? bank / BANK_PER_DEGREE - bend / 2 : 0;
        return bearingTo(place, target) + feed + drift;
    }

    /** Clockwise around the chosen point. */
    private circle(place: GroundPoint, speed: number): number {
        const radius = circlingRadius(this.spec);
        const centre = this.route.points[this.route.points.length - 1];
        const range = distanceTo(centre, place);
        const inwards = Math.max(-60, Math.min(85, ((range - radius) / radius) * 90));
        const bank = Math.atan((speed * speed) / (radius * GRAVITY)) / DEGREES;
        return bearingTo(centre, place) + 90 + inwards + bank / BANK_PER_DEGREE;
    }

    /** Altitude to fly now, metres; `lead` is how far ahead the descent is flown. */
    altitude(lead: number): number {
        const { entryAltitude, cruise, target } = this.route;
        if (!target) return Math.max(cruise, entryAltitude);
        return Math.min(cruise, descentAltitude(entryAltitude, this.toEntry - lead));
    }

    get descending(): boolean {
        const { entryAltitude, cruise, target } = this.route;
        return !!target && descentAltitude(entryAltitude, this.toEntry) < cruise - 30;
    }
}
