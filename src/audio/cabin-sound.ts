/** What a passenger hears besides the engines: air from the vents, airflow on the skin, voices. */
import type { SoundPlace } from "../core/types";
import { chain, filter, gain, glide, loopNoise } from "./nodes";

/** Middles of the vowel bands of a room full of voices, in hertz, and how loud each is. */
const VOICES = [
    [420, 1],
    [760, 0.7],
    [1250, 0.35],
] as const;

export class CabinSound {
    private readonly vents: GainNode;
    private readonly skin: GainNode;
    private readonly murmur: GainNode;

    constructor(
        private readonly context: AudioContext,
        noise: AudioBuffer,
        private readonly output: AudioNode
    ) {
        this.vents = gain(context);
        chain(
            loopNoise(context, noise),
            filter(context, "bandpass", 1700, 0.4),
            this.vents,
            output
        );
        this.skin = gain(context);
        chain(loopNoise(context, noise), filter(context, "bandpass", 520, 0.5), this.skin, output);
        this.murmur = gain(context);
        this.murmur.connect(output);
        for (const [frequency, level] of VOICES) {
            // Slow noise opens and closes each band about as fast as people speak.
            const syllables = gain(context, 9 * level);
            chain(loopNoise(context, noise), filter(context, "lowpass", 4, 0.7), syllables);
            const band = gain(context, 0.25 * level);
            syllables.connect(band.gain);
            const voice = filter(context, "bandpass", frequency, 3);
            chain(loopNoise(context, noise), voice, band, this.murmur);
        }
    }

    /** `airspeed` in knots; null away from the cabin. */
    update(place: SoundPlace | null, airspeed: number): void {
        const { context } = this;
        const flow = Math.min(1.2, airspeed / 280) ** 2;
        glide(this.vents.gain, place ? 0.018 + 0.012 * place.wall : 0, context, 0.2);
        glide(this.skin.gain, place ? flow * (0.03 + 0.11 * place.wall) : 0, context, 0.2);
        glide(this.murmur.gain, place ? 0.05 * place.company : 0, context, 0.3);
    }

    /** Two falling notes before an announcement. */
    chime(level: number): void {
        const { context } = this;
        [660, 550].forEach((frequency, i) => {
            const start = context.currentTime + 0.03 + i * 0.42;
            const source = context.createOscillator();
            const envelope = gain(context);
            source.frequency.value = frequency;
            envelope.gain.setValueAtTime(0, start);
            envelope.gain.linearRampToValueAtTime(0.17 * level, start + 0.015);
            envelope.gain.exponentialRampToValueAtTime(0.001, start + 1.1);
            chain(source, envelope, this.output);
            source.start(start);
            source.stop(start + 1.2);
        });
    }

    /** The short hiss of a radio when somebody starts to transmit. */
    squelch(noise: AudioBuffer): void {
        const { context } = this;
        const now = context.currentTime;
        const source = context.createBufferSource();
        source.buffer = noise;
        const envelope = gain(context);
        envelope.gain.setValueAtTime(0.06, now);
        envelope.gain.exponentialRampToValueAtTime(0.001, now + 0.13);
        chain(source, filter(context, "bandpass", 1900, 0.9), envelope, this.output);
        source.start(now, Math.random() * 2);
        source.stop(now + 0.15);
    }
}
