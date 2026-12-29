/** Audio variometer: faster, higher beeps in lift, a low tone in strong sink. */
import { chain, gain, glide, oscillator } from "./nodes";

export class VarioSound {
    private readonly tone: OscillatorNode;
    private readonly level: GainNode;
    private phase = 0;

    constructor(
        private readonly context: AudioContext,
        output: AudioNode
    ) {
        this.tone = oscillator(context, "triangle", 600);
        this.level = gain(context);
        chain(this.tone, this.level, output);
    }

    /** `climb` in m/s, or null to stay silent. */
    update(climb: number | null, delta: number): void {
        const context = this.context;
        let volume = 0;
        if (climb !== null && climb > 0.2) {
            const strength = Math.min(5, climb);
            this.phase = (this.phase + delta * (1.6 + 1.4 * strength)) % 1;
            volume = this.phase < 0.5 ? 0.08 : 0;
            glide(this.tone.frequency, 600 + 140 * strength, context, 0.03);
        } else if (climb !== null && climb < -2) {
            volume = 0.035;
            glide(this.tone.frequency, Math.max(220, 380 + 30 * climb), context, 0.1);
        }
        glide(this.level.gain, volume, context, 0.012);
    }
}
