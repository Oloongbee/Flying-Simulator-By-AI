/** High bypass turbofan: N1/N2 spool dynamics, lapse with Mach and density, thrust reverser. */
import type { ControlInputs } from "../../core/types";
import { SEA_LEVEL_DENSITY } from "../atmosphere";
import type { JetData } from "./data";
import { clamp, TurbineEngine, type EngineEnvironment } from "./engine";

const GROUND_IDLE = 20;
const FLIGHT_IDLE = 25;
const APPROACH_IDLE = 32;
const FULL = 100;
const REVERSE_LIMIT = 92;

function idleSpeed(environment: EngineEnvironment): number {
    if (environment.onGround) return GROUND_IDLE;
    return environment.approachIdle ? APPROACH_IDLE : FLIGHT_IDLE;
}

/** Seconds from selecting the afterburner until it lights. */
const LIGHT_DELAY = 1;

export class JetEngine extends TurbineEngine {
    /** 0 dry … 1 full afterburner. */
    private reheat = 0;
    private lighting = 0;

    constructor(
        private readonly data: JetData,
        private readonly hasReverser = true
    ) {
        super();
    }

    /** Low spool commanded by the thrust lever. */
    private command(throttle: number, environment: EngineEnvironment): number {
        const idle = idleSpeed(environment);
        const dry = throttle / (this.data.reheat?.from ?? 1);
        return Math.max(idle, GROUND_IDLE + (FULL - GROUND_IDLE) * clamp(dry, 0, 1));
    }

    /** Share of the afterburner the lever asks for. */
    private reheatDemand(throttle: number): number {
        const from = this.data.reheat?.from;
        return from === undefined ? 0 : clamp((throttle - from) / (1 - from), 0, 1);
    }

    private thrustAt(spool: number, environment: EngineEnvironment): number {
        const { mach, density } = environment;
        const [linear, square] = this.data.lapse ?? [0.95, 0.65];
        const thinning = (density / SEA_LEVEL_DENSITY) ** 0.75;
        const lapse = (1 - linear * mach + square * mach * mach) * thinning;
        const fraction = 0.03 * Math.min(1, spool / GROUND_IDLE) + 0.97 * (spool / FULL) ** 2.6;
        // Ram drag of the core air shows at low power and high speed.
        const ram = 0.05 * mach * Math.max(0, 1 - spool / 70);
        return this.data.thrust * (fraction * lapse - ram);
    }

    /** Extra thrust of the afterburner at `level`, on top of full dry thrust. */
    private reheatThrust(level: number, environment: EngineEnvironment): number {
        const reheat = this.data.reheat;
        if (!reheat || level <= 0) return 0;
        const { mach, density } = environment;
        const [linear, square] = reheat.lapse;
        const thinning = (density / SEA_LEVEL_DENSITY) ** 0.75;
        const wet = reheat.thrust * (1 - linear * mach + square * mach * mach) * thinning;
        return level * (wet - this.thrustAt(FULL, environment));
    }

    steadyThrust(throttle: number, environment: EngineEnvironment): number {
        const dry = this.thrustAt(this.command(throttle, environment), environment);
        return dry + this.reheatThrust(this.reheatDemand(throttle), environment);
    }

    private windmill(environment: EngineEnvironment): number {
        return Math.min(25, Math.abs(environment.mach) * 55);
    }

    reset(running: boolean, throttle: number, environment: EngineEnvironment): void {
        const state = this.state;
        state.running = running;
        state.failed = false;
        state.cranking = false;
        state.lowSpool = running ? this.command(throttle, environment) : this.windmill(environment);
        state.highSpool = running ? 60 + (state.lowSpool - GROUND_IDLE) * 0.475 : state.lowSpool;
        state.reverser = 0;
        state.propellerAngle = 0;
        this.reheat = running ? this.reheatDemand(throttle) : 0;
        this.lighting = this.reheat > 0 ? LIGHT_DELAY : 0;
        state.thrust = running
            ? this.thrustAt(state.lowSpool, environment) +
              this.reheatThrust(this.reheat, environment)
            : 0;
        state.oilTemperature = running ? 170 : 60;
        state.exhaustGasTemperature = running ? 750 + 850 * (state.lowSpool / 100) ** 3 : 60;
        state.oilPressure = running ? 45 : 0;
        state.torque = 0;
        this.gauges(environment);
    }

    private gauges(environment: EngineEnvironment): void {
        const state = this.state;
        const reheat = this.data.reheat;
        const rated = reheat?.thrust ?? this.data.thrust;
        state.powerFraction = clamp(state.thrust / rated, 0, 1);
        state.revolutionsPerMinute = state.lowSpool * 50;
        const dryThrust = state.thrust - this.reheatThrust(this.reheat, environment);
        const burn = clamp((dryThrust / this.data.thrust) * (1 + 0.6 * environment.mach), 0, 1);
        const dry = this.data.fuelIdle + (this.data.fuelMaximum - this.data.fuelIdle) * burn;
        const wet = reheat ? this.reheat * (reheat.fuel - this.data.fuelMaximum) : 0;
        state.fuelFlow = state.running ? dry + wet : 0;
    }

    /** Lights only with the spool up, after a short delay; goes out at once. */
    private stepReheat(demand: number, delta: number): void {
        if (demand <= 0 || this.state.lowSpool < 95) {
            this.lighting = 0;
            this.reheat = Math.max(0, this.reheat - 4 * delta);
            return;
        }
        this.lighting = Math.min(LIGHT_DELAY, this.lighting + delta);
        if (this.lighting < LIGHT_DELAY) return;
        const change = 0.6 * delta;
        this.reheat += clamp(demand - this.reheat, -change, change);
    }

    step(controls: ControlInputs, environment: EngineEnvironment, delta: number): void {
        const state = this.state;
        const running = this.combustion(controls, environment);

        const reversing =
            this.hasReverser &&
            !state.failed &&
            controls.reverseThrust > 0.05 &&
            controls.throttle < 0.08 &&
            environment.onGround;
        state.reverser = clamp(state.reverser + (reversing ? delta : -delta) / 1.5, 0, 1);

        let low = state.lowSpool;
        if (running) {
            let target = this.command(controls.throttle, environment);
            if (reversing && state.reverser > 0.5) {
                target += (REVERSE_LIMIT - target) * clamp(controls.reverseThrust, 0, 1);
            }
            // Slow to leave idle, quick in the upper range.
            const range = clamp((low - GROUND_IDLE) / 80, 0, 1);
            // After light-off the fan needs about a quarter of a minute to reach idle.
            const quick = this.data.response ?? 1;
            const limit = low < GROUND_IDLE - 0.5 ? 1.3 : quick * (6 + 26 * range * range);
            const rise = Math.min(limit, 2.5 * (target - low));
            const fall = Math.max(-quick * (7 + 18 * range), 2 * (target - low));
            low += (target > low ? rise : fall) * delta;
        } else {
            const rest = state.cranking ? 6 : this.windmill(environment);
            low += (rest - low) * Math.min(1, delta / 4);
        }
        state.lowSpool = clamp(low, 0, 104);
        const high = running
            ? Math.max(25, 60 + (state.lowSpool - GROUND_IDLE) * 0.475)
            : state.cranking
              ? 28
              : this.windmill(environment);
        const starting = running && state.highSpool < 58;
        const spoolRate = state.cranking || starting ? 3 : 18;
        state.highSpool += clamp(high - state.highSpool, -spoolRate * delta, spoolRate * delta);

        this.stepReheat(running ? this.reheatDemand(controls.throttle) : 0, delta);
        if (running) {
            // The reverser redirects about 40 % of the thrust forward.
            state.thrust =
                this.thrustAt(state.lowSpool, environment) * (1 - 1.4 * state.reverser) +
                this.reheatThrust(this.reheat, environment);
        } else {
            const drag = -0.03 * this.data.thrust * environment.mach;
            // A failure loses its thrust while the fan runs down, not in one step.
            const share = state.failed ? Math.min(1, delta / 1.2) : 1;
            state.thrust += (drag - state.thrust) * share;
        }
        const exhaust = running ? 750 + 850 * (state.lowSpool / 100) ** 3 : 60;
        state.exhaustGasTemperature +=
            (exhaust - state.exhaustGasTemperature) * Math.min(1, delta / (running ? 2 : 20));
        state.oilTemperature +=
            ((running ? 190 : 60) - state.oilTemperature) * Math.min(1, delta / 120);
        state.oilPressure = state.highSpool * 0.7;
        state.propellerAngle =
            (state.propellerAngle + state.lowSpool * 1.6 * delta) % (Math.PI * 2);
        this.gauges(environment);
    }
}
