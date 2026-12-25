/** Gear, spoilers, stick shaker, overspeed clacker and autopilot tone of the larger aircraft. */
import type { AircraftSpec, AircraftState } from "../core/types";
import { flapSpeedLimit } from "../game/aircraft-profile";
import { chain, filter, gain, glide, loopNoise, oscillator } from "./nodes";

export function isOverspeed(spec: AircraftSpec, state: AircraftState): boolean {
    const speed = state.indicatedAirspeed;
    const { neverExceed, maximumMach, maximumGearExtended } = spec.speeds;
    const flapLimit = flapSpeedLimit(spec, state.flapAngle);
    return (
        speed > neverExceed ||
        (maximumMach !== null && state.mach > maximumMach) ||
        (flapLimit !== null && speed > flapLimit + 3) ||
        (spec.retractableGear &&
            maximumGearExtended !== null &&
            state.gearPosition > 0.05 &&
            speed > maximumGearExtended + 3)
    );
}

export class SystemSounds {
    private readonly gearGain: GainNode;
    private readonly airGain: GainNode;
    private readonly airFilter: BiquadFilterNode;
    private readonly shakerGain: GainNode;
    private readonly clackerGain: GainNode;
    private lastGear = -1;
    private gearMoving = 0;

    constructor(
        private readonly context: AudioContext,
        noise: AudioBuffer,
        private readonly output: AudioNode,
        private readonly thud: (level: number) => void
    ) {
        this.gearGain = gain(context);
        const pump = oscillator(context, "sawtooth", 92);
        chain(pump, filter(context, "bandpass", 480, 1.4), this.gearGain, output);

        this.airFilter = filter(context, "bandpass", 260, 0.7);
        this.airGain = gain(context);
        chain(loopNoise(context, noise), this.airFilter, this.airGain, output);

        // Stick shaker: a rattle chopped about 20 times a second.
        this.shakerGain = gain(context);
        const rattle = gain(context, 0.5);
        const chop = gain(context, 0.5);
        oscillator(context, "square", 21).connect(chop).connect(rattle.gain);
        chain(oscillator(context, "sawtooth", 58), rattle, this.shakerGain, output);

        this.clackerGain = gain(context);
        const clack = gain(context, 0.5);
        const beat = gain(context, 0.5);
        oscillator(context, "square", 7.5).connect(beat).connect(clack.gain);
        chain(oscillator(context, "square", 960), clack, this.clackerGain, output);
    }

    reset(): void {
        this.lastGear = -1;
        this.gearMoving = 0;
    }

    update(spec: AircraftSpec, state: AircraftState, delta: number): void {
        const context = this.context;
        const gear = state.gearPosition;
        if (this.lastGear >= 0 && Math.abs(gear - this.lastGear) > 0.0005) {
            this.gearMoving = 0.15;
            // Lock clunk on arrival.
            if (gear >= 0.999 || gear <= 0.001) this.thud(0.7);
        }
        this.lastGear = gear;
        this.gearMoving = Math.max(0, this.gearMoving - delta);
        glide(this.gearGain.gain, this.gearMoving > 0 ? 0.09 : 0, context);

        // Dynamic pressure relative to the never-exceed speed.
        const pressure = Math.min(1, (state.indicatedAirspeed / spec.speeds.neverExceed) ** 2);
        const extended = spec.retractableGear ? gear * 0.6 : 0;
        glide(this.airGain.gain, (state.spoilerPosition + extended) * pressure * 1.2, context, 0.1);
        glide(this.airFilter.frequency, 180 + state.spoilerPosition * 250, context, 0.1);

        const shake = !state.onGround && state.stallWarning > 0.05;
        glide(this.shakerGain.gain, shake ? 0.28 : 0, context, 0.02);
        glide(this.clackerGain.gain, isOverspeed(spec, state) ? 0.07 : 0, context, 0.02);
    }

    /** Falling two-tone wail played when the autopilot lets go. */
    autopilotDisconnect(): void {
        const context = this.context;
        const now = context.currentTime;
        for (let i = 0; i < 3; i++) {
            const source = context.createOscillator();
            const envelope = gain(context);
            const start = now + i * 0.22;
            source.type = "triangle";
            source.frequency.setValueAtTime(880, start);
            source.frequency.linearRampToValueAtTime(520, start + 0.16);
            envelope.gain.setValueAtTime(0, start);
            envelope.gain.linearRampToValueAtTime(0.16, start + 0.02);
            envelope.gain.linearRampToValueAtTime(0, start + 0.18);
            chain(source, envelope, this.output);
            source.start(start);
            source.stop(start + 0.2);
        }
    }

    /** Short beep standing in for a voice when none is installed. */
    beep(): void {
        const context = this.context;
        const now = context.currentTime;
        const source = context.createOscillator();
        const envelope = gain(context);
        source.frequency.value = 1100;
        envelope.gain.setValueAtTime(0, now);
        envelope.gain.linearRampToValueAtTime(0.08, now + 0.01);
        envelope.gain.linearRampToValueAtTime(0, now + 0.1);
        chain(source, envelope, this.output);
        source.start(now);
        source.stop(now + 0.12);
    }
}
