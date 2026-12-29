/** Rain drumming on the fuselage: filtered noise that grows with rain and airspeed. */
import { chain, filter, gain, glide, loopNoise } from "./nodes";

/** Loudness 0 … 1 of the rain for a rain rate, speed in knots and listening position. */
export function rainLevel(rain: number, airspeed: number, inside: boolean): number {
    if (rain <= 0) return 0;
    const rush = Math.min(1, Math.max(0, airspeed) / 160);
    return Math.sqrt(rain) * (0.07 + 0.13 * rush) * (inside ? 1 : 0.4);
}

export class RainSound {
    private readonly level: GainNode;
    private readonly tone: BiquadFilterNode;

    constructor(
        private readonly context: AudioContext,
        noise: AudioBuffer,
        output: AudioNode
    ) {
        this.level = gain(context);
        this.tone = filter(context, "lowpass", 3500, 0.5);
        const floor = filter(context, "highpass", 700, 0.5);
        chain(loopNoise(context, noise), floor, this.tone, this.level, output);
    }

    update(rain: number, airspeed: number, inside: boolean): void {
        glide(this.level.gain, rainLevel(rain, airspeed, inside), this.context, 0.3);
        glide(this.tone.frequency, 2800 + 22 * Math.min(200, airspeed), this.context, 0.3);
    }
}
