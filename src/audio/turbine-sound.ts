/** Synthesised turbofans and turboprops, one voice per engine so the pitches beat. */
import type { AircraftSpec, EngineState } from "../core/types";
import { chain, filter, gain, glide, loopNoise, oscillator } from "./nodes";

interface Voice {
    tone: OscillatorNode;
    second: OscillatorNode;
    toneGain: GainNode;
    secondGain: GainNode;
    detune: number;
}

export class TurbineSound {
    private readonly voices: Voice[] = [];
    private readonly rumbleFilter: BiquadFilterNode;
    private readonly rumbleGain: GainNode;
    private readonly hissFilter: BiquadFilterNode;
    private readonly hissGain: GainNode;
    private readonly reverseGain: GainNode;
    private readonly jet: boolean;
    private readonly reheatGain: GainNode | null = null;
    readonly bus: GainNode;
    /** Towards the side on which the engines are nearest. */
    private readonly direction: StereoPannerNode;

    /** `inside` passes through the cabin filter, `output` is the unmuffled bus. */
    constructor(
        private readonly context: AudioContext,
        noise: AudioBuffer,
        output: AudioNode,
        spec: AircraftSpec
    ) {
        this.jet = spec.engineKind === "turbofan";
        this.bus = gain(context, 1);
        this.direction = context.createStereoPanner();
        chain(this.bus, this.direction, output);
        const count = spec.engineCount;
        const harmonics = [0, 1, 0.55, 0.3, 0.22, 0.12, 0.08];
        const wave = context.createPeriodicWave(
            new Float32Array(harmonics.length),
            new Float32Array(harmonics)
        );
        for (let i = 0; i < count; i++) {
            const tone = oscillator(context, "sine", 100);
            if (!this.jet) tone.setPeriodicWave(wave);
            const second = oscillator(context, this.jet ? "sawtooth" : "triangle", 100);
            const toneGain = gain(context);
            const secondGain = gain(context);
            chain(tone, toneGain, this.bus);
            chain(second, filter(context, "lowpass", this.jet ? 900 : 5000), secondGain, this.bus);
            const detune = 1 + (i - (count - 1) / 2) * 0.009;
            this.voices.push({ tone, second, toneGain, secondGain, detune });
        }
        this.rumbleFilter = filter(context, "lowpass", 200, 0.7);
        this.rumbleGain = gain(context);
        chain(loopNoise(context, noise), this.rumbleFilter, this.rumbleGain, this.bus);
        this.hissFilter = filter(context, "bandpass", 2400, 0.6);
        this.hissGain = gain(context);
        chain(loopNoise(context, noise), this.hissFilter, this.hissGain, this.bus);
        this.reverseGain = gain(context);
        const roar = filter(context, "bandpass", 420, 0.6);
        chain(loopNoise(context, noise), roar, this.reverseGain, this.bus);
        if (spec.afterburner !== null) {
            this.reheatGain = gain(context);
            const crackle = filter(context, "lowpass", 650, 1.2);
            chain(loopNoise(context, noise), crackle, this.reheatGain, this.bus);
        }
    }

    /** `level` 1 is the flight deck or outside; `side` -1 … 1 from left to right ear. */
    place(level: number, side: number): void {
        glide(this.bus.gain, level, this.context, 0.15);
        glide(this.direction.pan, side, this.context, 0.1);
    }

    update(engines: EngineState[], doppler: number, inside: boolean): void {
        const share = 1 / Math.sqrt(this.voices.length);
        let power = 0;
        let reverser = 0;
        this.voices.forEach((voice, index) => {
            const engine = engines[index] ?? engines[engines.length - 1];
            const pitch = voice.detune * doppler;
            if (this.jet) this.updateFan(voice, engine, pitch, share, inside);
            else this.updatePropeller(voice, engine, pitch, share);
            const spool = engine.running ? engine.lowSpool || engine.powerFraction * 100 : 0;
            power += spool / 100 / this.voices.length;
            reverser = Math.max(reverser, engine.reverser * (spool / 100));
        });
        const context = this.context;
        const roar = this.jet ? power * power : power * 0.3;
        glide(this.rumbleGain.gain, roar * (inside ? 0.5 : 0.8), context, 0.15);
        glide(this.rumbleFilter.frequency, 90 + power * 500, context, 0.15);
        const hiss = this.jet ? power * power * (inside ? 0.04 : 0.16) : power * 0.04;
        glide(this.hissGain.gain, hiss, context, 0.15);
        glide(this.hissFilter.frequency, (1200 + power * 2600) * doppler, context, 0.15);
        glide(this.reverseGain.gain, Math.min(0.7, reverser * 1.1), context, 0.2);
        if (this.reheatGain) {
            // Fuel flow above full dry power is what the afterburner burns.
            const flame = Math.max(0, Math.min(1, ((engines[0]?.fuelFlow ?? 0) - 2000) / 5000));
            glide(this.reheatGain.gain, flame * (inside ? 0.7 : 1.2), context, 0.25);
        }
    }

    /** Fan whine following N1, with the buzz-saw of a supersonic fan tip near take-off power. */
    private updateFan(
        voice: Voice,
        engine: EngineState,
        pitch: number,
        share: number,
        inside: boolean
    ): void {
        const context = this.context;
        const spool = Math.max(0, engine.lowSpool);
        const turning = Math.min(1, spool / 20);
        const buzz = Math.max(0, (spool - 65) / 35);
        glide(voice.tone.frequency, (240 + spool * 21) * pitch, context, 0.1);
        glide(voice.second.frequency, Math.max(10, spool * 2.9) * pitch, context, 0.1);
        const whine = turning * (inside ? 0.035 : 0.075) * (1 - buzz * 0.4);
        glide(voice.toneGain.gain, whine * share, context, 0.1);
        glide(voice.secondGain.gain, buzz * (inside ? 0.05 : 0.14) * share, context, 0.1);
    }

    /** Four blades at about 1700 rpm, plus the thin whine of the gas generator. */
    private updatePropeller(voice: Voice, engine: EngineState, pitch: number, share: number) {
        const context = this.context;
        const rpm = engine.revolutionsPerMinute;
        const turning = Math.min(1, rpm / 700);
        const load = engine.running ? Math.min(1, engine.powerFraction) : 0;
        const bladePass = Math.max(8, (rpm / 60) * 4) * pitch;
        glide(voice.tone.frequency, bladePass, context);
        glide(voice.toneGain.gain, turning * (0.16 + 0.26 * load) * share, context);
        glide(voice.second.frequency, (600 + engine.highSpool * 32) * pitch, context, 0.1);
        const whine = Math.min(1, engine.highSpool / 40);
        glide(voice.secondGain.gain, whine * 0.022 * share, context, 0.1);
    }
}
