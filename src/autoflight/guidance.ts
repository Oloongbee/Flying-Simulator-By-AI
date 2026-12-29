/** Lateral and vertical guidance: bank, flight path angle and heading demands. */
import type { AircraftSpec, AircraftState, AutoflightState, NavigationState } from "../core/types";
import { approach, clamp, DEGREES, GRAVITY, KNOT } from "./plant";

const FOOT = 0.3048;
const NAUTICAL_MILE = 1852;
const AIMING_POINT = 300;
const GLIDE_SLOPE = 3;
const GLIDE_SCALE = 0.7;
/** Feet per minute towards a selected altitude. */
export const CLIMB_RATES = {
    c172: [500, 500],
    ask21: [500, 500],
    f16: [4000, 3000],
    kingair350: [2000, 1800],
    a320: [2200, 1800],
    b747: [1800, 1800],
    a380: [1800, 1800],
} as const;

const wrap = (angle: number) => ((((angle + 180) % 360) + 360) % 360) - 180;

export interface Demand {
    /** Degrees. */
    bank: number;
    /** Flight path angle, radians. */
    path: number;
    /** How quickly the path demand is followed, 1/s. */
    gain: number;
    /** Heading to hold with the rudder (decrab and rollout), otherwise null. */
    rudderHeading: number | null;
}

export class Guidance {
    readonly demand: Demand = { bank: 0, path: 0, gain: 0.5, rudderHeading: null };
    course = 0;
    private localizer = false;
    private glide = false;
    private flare = false;
    private rollout = false;
    /** Descending faster than the glide slope to meet it from above. */
    private chasing = false;
    private groundLevel: number | null = null;
    private flareSink = 3;
    private bank = 0;

    constructor(private readonly spec: AircraftSpec) {}

    get established(): boolean {
        return this.localizer;
    }

    get flaring(): boolean {
        return this.flare || this.rollout;
    }

    resetApproach(): void {
        this.localizer = this.glide = this.flare = this.rollout = this.chasing = false;
        this.groundLevel = null;
    }

    engage(aircraft: AircraftState): void {
        this.bank = clamp(aircraft.bank, -30, 30);
    }

    /** Updates `demand` and the mode fields of `state`. */
    update(
        state: AutoflightState,
        aircraft: AircraftState,
        navigation: NavigationState,
        delta: number
    ): void {
        const relative = (navigation.bearing - this.course) * DEGREES;
        const along = -navigation.distance * NAUTICAL_MILE * Math.cos(relative);
        const cross = -navigation.distance * NAUTICAL_MILE * Math.sin(relative);
        if (aircraft.onGround && (this.flare || this.rollout)) {
            this.rollout = true;
            this.flare = false;
        }
        // Gone around after a flare: start the approach again.
        if (this.flaring && aircraft.heightAboveGround > 60 && aircraft.velocity.y > 1) {
            this.resetApproach();
        }
        this.lateral(state, aircraft, navigation, cross, delta);
        this.vertical(state, aircraft, navigation, along);
    }

    private lateral(
        state: AutoflightState,
        aircraft: AircraftState,
        navigation: NavigationState,
        cross: number,
        delta: number
    ): void {
        const demand = this.demand;
        const ground = Math.max(aircraft.groundSpeed * KNOT, 30);
        const drift = wrap(aircraft.track - this.course);
        const height = aircraft.heightAboveGround;
        demand.rudderHeading = null;
        if (state.approachArmed && !this.localizer && navigation.localizerValid) {
            const angle = Math.abs(drift) * DEGREES;
            const crossRate = ground * Math.abs(Math.sin(drift * DEGREES));
            const radius = (ground * ground) / (GRAVITY * Math.tan(22 * DEGREES));
            const lead = radius * (1 - Math.cos(angle)) + 5 * crossRate + 150;
            this.localizer = Math.abs(cross) < lead && Math.abs(drift) < 100;
        }
        if (this.rollout) {
            const steer = clamp(-0.25 * cross - 1.2 * ground * Math.sin(drift * DEGREES), -6, 6);
            demand.rudderHeading = this.course + steer;
            demand.bank = 0;
            this.bank = 0;
            return;
        }
        let bank: number;
        let limit = 26;
        let rollRate = 5;
        if (this.localizer) {
            const low = height < 60;
            const time = low ? 9 : 14;
            const sine = clamp(-cross / (time * ground), -0.5, 0.5);
            const wanted = this.course + Math.asin(sine) / DEGREES;
            bank = wrap(wanted - aircraft.track) * (low ? 2.5 : 2);
            if (height < 120) limit = 10;
            if (height < 15 && this.flare) {
                demand.rudderHeading = this.course;
                limit = 4;
                rollRate = 6;
            }
        } else {
            bank = wrap(state.targetHeading - aircraft.heading) * 1.5;
        }
        this.bank = approach(this.bank, clamp(bank, -limit, limit), rollRate * delta);
        demand.bank = this.bank;
    }

    private vertical(
        state: AutoflightState,
        aircraft: AircraftState,
        navigation: NavigationState,
        along: number
    ): void {
        const demand = this.demand;
        const speed = Math.max(aircraft.trueAirspeed * KNOT, 45);
        const altitude = aircraft.altitude;
        const toAim = AIMING_POINT - along;
        const deflection = navigation.glideSlopeDeflection;
        if (this.localizer && navigation.glideSlopeValid && Math.abs(deflection) < 0.95) {
            const elevation = (GLIDE_SLOPE - deflection * GLIDE_SCALE) * DEGREES;
            if (toAim > 200) this.groundLevel = altitude - Math.tan(elevation) * toAim;
        }
        let onPath = 0;
        if (this.groundLevel !== null) {
            const wanted = this.groundLevel + Math.tan(GLIDE_SLOPE * DEGREES) * toAim;
            onPath = wanted - altitude;
            // Captured from below, or from just above.
            if (!this.glide && this.localizer && onPath < 22 && onPath > -30) this.glide = true;
        }
        const height = aircraft.heightAboveGround;
        const flareHeight = this.spec.heights.flare * FOOT;
        if (this.glide && !this.flare && !this.rollout && height < flareHeight * 1.25) {
            this.flare = true;
            this.flareSink = Math.max(1.5, -aircraft.velocity.y);
        }
        let climb: number;
        demand.gain = 0.5;
        if (this.flare || this.rollout) {
            const ahead = clamp(height + aircraft.velocity.y * 0.9, 0, flareHeight);
            climb = -(0.65 + (ahead / flareHeight) * (this.flareSink - 0.65));
            demand.gain = 1.4;
        } else if (this.glide) {
            const descent = aircraft.groundSpeed * KNOT * Math.tan(GLIDE_SLOPE * DEGREES);
            climb = -descent + clamp(0.16 * onPath, -4, 4);
            demand.gain = 0.8;
        } else {
            climb = this.selectedClimb(state, aircraft);
        }
        const above = navigation.glideSlopeValid && (deflection <= -0.95 || onPath < -30);
        this.chasing =
            this.localizer &&
            state.approachArmed &&
            !this.glide &&
            above &&
            height > 300 &&
            toAim > 3000;
        if (this.chasing) {
            const descent = aircraft.groundSpeed * KNOT * Math.tan(GLIDE_SLOPE * DEGREES);
            const excess = onPath < 0 ? -onPath * 0.06 : 6;
            climb = Math.min(climb, -descent - clamp(excess, 1.5, 6));
        }
        demand.path = Math.asin(clamp(climb / speed, -0.2, 0.2));
    }

    /** Vertical speed in m/s towards the selected altitude. */
    private selectedClimb(state: AutoflightState, aircraft: AircraftState): number {
        const [up, down] = CLIMB_RATES[this.spec.id];
        const error = state.targetAltitude * FOOT - aircraft.altitude;
        const capture = 0.1 * error;
        let climb = clamp(capture, (-down * FOOT) / 60, (up * FOOT) / 60);
        if (state.verticalMode === "verticalSpeed") {
            const selected = (state.targetVerticalSpeed * FOOT) / 60;
            const towards = selected * error > 0;
            if (towards && Math.abs(capture) <= Math.abs(selected)) {
                state.verticalMode = "altitude";
            } else {
                climb = selected;
            }
        }
        return climb;
    }

    /** Mode fields for the displays. */
    publish(state: AutoflightState, aircraft: AircraftState): void {
        const active = state.autopilot || state.approachArmed;
        if (!active) {
            state.lateralMode = state.verticalMode = "off";
            return;
        }
        state.lateralMode = this.rollout ? "rollout" : this.localizer ? "localizer" : "heading";
        if (this.flare || this.rollout) state.verticalMode = "flare";
        else if (this.glide) state.verticalMode = "glideSlope";
        else if (this.chasing) {
            const climb = (this.demand.path * aircraft.trueAirspeed * KNOT * 60) / FOOT;
            state.targetVerticalSpeed = Math.round(climb / 100) * 100;
        } else if (state.verticalMode !== "verticalSpeed") {
            state.verticalMode = "altitude";
            const [up, down] = CLIMB_RATES[this.spec.id];
            const climb = (this.demand.path * aircraft.trueAirspeed * KNOT * 60) / FOOT;
            state.targetVerticalSpeed = Math.round(clamp(climb, -down, up) / 100) * 100;
        }
    }
}
