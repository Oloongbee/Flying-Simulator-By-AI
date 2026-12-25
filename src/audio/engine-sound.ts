/** Synthesised four-cylinder engine with propeller beat and starter motor. */
import type { EngineState } from "../core/types";
import { chain, filter, gain, glide, loopNoise, oscillator } from "./nodes";

export class EngineSound {
    private readonly firing: OscillatorNode;
    private readonly half: OscillatorNode;
    private readonly beat: OscillatorNode;
    private readonly firingGain: GainNode;
    private readonly halfGain: GainNode;
    private readonly beatDepth: GainNode;
    private readonly exhaustFilter: BiquadFilterNode;
    private readonly exhaustGain: GainNode;
    private readonly tone: BiquadFilterNode;
    private readonly level: GainNode;
    private readonly starter: OscillatorNode;
    private readonly starterGain: GainNode;

    constructor(
        private readonly context: AudioContext,
        noise: AudioBuffer,
        output: AudioNode
    ) {
        const harmonics = [0, 1, 0.7, 0.45, 0.35, 0.22, 0.18, 0.1, 0.08, 0.05];
        const wave = context.createPeriodicWave(
            new Float32Array(harmonics.length),
            new Float32Array(harmonics)
        );
        this.firing = oscillator(context, "sine", 20);
        this.firing.setPeriodicWave(wave);
        // Half firing frequency: the uneven cylinder-to-cylinder character.
        this.half = oscillator(context, "triangle", 10);
        this.beat = oscillator(context, "sine", 10);
        this.firingGain = gain(context);
        this.halfGain = gain(context);
        this.tone = filter(context, "lowpass", 600);
        this.level = gain(context, 1);
        this.beatDepth = gain(context);
        this.beat.connect(this.beatDepth).connect(this.level.gain);
        chain(this.firing, this.firingGain, this.tone);
        chain(this.half, this.halfGain, this.tone);

        const exhaust = loopNoise(context, noise);
        this.exhaustFilter = filter(context, "bandpass", 180, 1.2);
        this.exhaustGain = gain(context);
        chain(exhaust, this.exhaustFilter, this.exhaustGain, this.tone);
        chain(this.tone, this.level, output);

        // Slow random detune so the idle is never perfectly regular.
        const wobble = loopNoise(context, noise);
        const wobbleDepth = gain(context, 260);
        chain(wobble, filter(context, "lowpass", 9), wobbleDepth);
        wobbleDepth.connect(this.firing.detune);
        wobbleDepth.connect(this.half.detune);

        this.starter = oscillator(context, "sawtooth", 200);
        this.starterGain = gain(context);
        chain(this.starter, filter(context, "bandpass", 700, 2), this.starterGain, output);
    }

    update(engine: EngineState, doppler: number, time: number): void {
        const context = this.context;
        const rpm = engine.revolutionsPerMinute;
        const firing = Math.max(8, (rpm / 60) * 2) * doppler;
        const load = engine.running ? Math.min(1, engine.powerFraction) : 0;
        const turning = Math.min(1, rpm / 500);
        const combustion = engine.running ? 1 : 0.15;
        glide(this.firing.frequency, firing, context);
        glide(this.half.frequency, firing / 2, context);
        glide(this.beat.frequency, firing / 2, context);
        glide(this.firingGain.gain, turning * combustion * (0.22 + 0.3 * load), context);
        glide(this.halfGain.gain, turning * combustion * (0.2 - 0.08 * load), context);
        glide(this.beatDepth.gain, 0.12 + 0.1 * load, context);
        glide(this.exhaustFilter.frequency, firing * 3, context);
        glide(this.exhaustGain.gain, turning * combustion * (0.12 + 0.45 * load), context);
        glide(this.tone.frequency, 350 + rpm * 0.35 + load * 1400, context);

        const cranking = engine.cranking && !engine.running;
        // The motor labours against each compression stroke.
        const stroke = 0.6 + 0.4 * Math.sin(time * Math.PI * 2 * 7);
        glide(this.starter.frequency, 190 + 90 * stroke, context, 0.02);
        glide(this.starterGain.gain, cranking ? 0.14 * stroke : 0, context, 0.02);
    }
}
