/** Airframe, undercarriage and cockpit sounds. */
import { AIRCRAFT_SPECS } from "../core/aircraft-specs";
import type { AircraftSpec, AircraftState, SurfaceKind } from "../core/types";
import { chain, filter, gain, glide, loopNoise, oscillator } from "./nodes";

export class EffectSounds {
    private readonly windFilter: BiquadFilterNode;
    private readonly windGain: GainNode;
    private readonly rumbleFilter: BiquadFilterNode;
    private readonly rumbleGain: GainNode;
    private readonly squealGain: GainNode;
    private readonly hissGain: GainNode;
    private glider = false;
    private readonly flapGain: GainNode;
    private readonly horn: OscillatorNode;
    private readonly hornGain: GainNode;
    private lastFlap = 0;
    private flapMoving = 0;
    /** Airspeed at which the wind noise reaches its reference level. */
    private windReference = 120;
    private heavy = 0;
    private shaker = false;

    constructor(
        private readonly context: AudioContext,
        private readonly noise: AudioBuffer,
        private readonly output: AudioNode
    ) {
        this.windFilter = filter(context, "bandpass", 500, 0.5);
        this.windGain = gain(context);
        chain(loopNoise(context, noise), this.windFilter, this.windGain, output);

        this.rumbleFilter = filter(context, "lowpass", 110, 0.9);
        this.rumbleGain = gain(context);
        chain(loopNoise(context, noise), this.rumbleFilter, this.rumbleGain, output);

        this.hissGain = gain(context);
        const hiss = filter(context, "highpass", 1800, 0.7);
        chain(loopNoise(context, noise), hiss, this.hissGain, output);

        this.squealGain = gain(context);
        chain(oscillator(context, "sine", 2350), this.squealGain, output);

        this.flapGain = gain(context);
        const motor = oscillator(context, "sawtooth", 165);
        chain(motor, filter(context, "lowpass", 900), this.flapGain, output);

        // Reed horn: buzzy tone with a fast flutter.
        this.horn = oscillator(context, "square", 430);
        const flutter = gain(context, 1);
        const flutterDepth = gain(context, 0.4);
        oscillator(context, "sine", 27).connect(flutterDepth).connect(flutter.gain);
        this.hornGain = gain(context);
        chain(this.horn, filter(context, "bandpass", 1300, 1.5), flutter, this.hornGain, output);
    }

    setAircraft(spec: AircraftSpec): void {
        const light = spec.id === AIRCRAFT_SPECS.c172.id;
        this.glider = spec.engineKind === "none";
        // Without an engine the airflow is what the pilot hears.
        const reference = this.glider ? 85 : spec.speeds.neverExceed * 0.95;
        this.windReference = light ? 120 : reference;
        this.heavy = light ? 0 : Math.min(1, spec.typicalMass / 100000);
        // Larger aircraft have a stick shaker instead of the reed horn.
        this.shaker = !light;
        this.lastFlap = 0;
    }

    update(state: AircraftState, surface: SurfaceKind, braking: number, delta: number): void {
        const context = this.context;
        const speed = Math.min(1.6, state.indicatedAirspeed / this.windReference);
        glide(this.windGain.gain, speed * speed * 0.5 + state.buffet * 0.15, context, 0.1);
        glide(this.windFilter.frequency, 250 + speed * 900, context, 0.1);

        const brakes = this.glider ? state.spoilerPosition * Math.min(1.5, speed) : 0;
        glide(this.hissGain.gain, brakes * 0.14, context, 0.1);

        const rollSpeed = this.glider ? 25 : 50;
        const roll = state.onGround ? Math.min(1, state.groundSpeed / rollSpeed) : 0;
        const rough = surface === "runway" || surface === "taxiway" ? 1 : 2.4;
        const buffet = state.buffet * 0.5;
        glide(this.rumbleGain.gain, roll * 0.9 * rough + buffet, context);
        glide(this.rumbleFilter.frequency, 70 + roll * 150 * rough, context);

        const squeal =
            state.onGround && braking > 0.5 && state.groundSpeed > 2 && state.groundSpeed < 30;
        const skid = Math.max(state.wheels[1].skid, state.wheels[2].skid);
        glide(this.squealGain.gain, squeal ? 0.012 + skid * 0.03 : 0, context);

        if (Math.abs(state.flapAngle - this.lastFlap) > 0.001) this.flapMoving = 0.15;
        this.lastFlap = state.flapAngle;
        this.flapMoving = Math.max(0, this.flapMoving - delta);
        glide(this.flapGain.gain, this.flapMoving > 0 ? 0.05 : 0, context);

        const warning = this.shaker ? 0 : state.stallWarning;
        glide(this.horn.frequency, 380 + warning * 140, context, 0.08);
        glide(this.hornGain.gain, warning > 0.05 ? 0.05 + warning * 0.09 : 0, context, 0.04);
    }

    /** A short filtered noise burst, used for clicks, tyre chirps and impacts. */
    burst(frequency: number, level: number, length: number, type: BiquadFilterType): void {
        const context = this.context;
        const source = context.createBufferSource();
        source.buffer = this.noise;
        const envelope = gain(context);
        const now = context.currentTime;
        envelope.gain.setValueAtTime(0, now);
        envelope.gain.linearRampToValueAtTime(level, now + 0.004);
        envelope.gain.exponentialRampToValueAtTime(0.0001, now + length);
        chain(source, filter(context, type, frequency, 1.4), envelope, this.output);
        source.start(now, Math.random());
        source.stop(now + length + 0.05);
    }

    click(): void {
        this.burst(2600, 0.25, 0.04, "bandpass");
    }

    thud(level: number): void {
        this.burst(130, level, 0.25, "lowpass");
    }

    chirp(intensity: number): void {
        if (this.heavy > 0) {
            this.burst(60, 0.4 + this.heavy * (0.5 + intensity * 0.5), 0.9, "lowpass");
        }
        this.burst(1500, 0.35 + intensity * 0.3, 0.22, "bandpass");
        this.burst(160, 0.5 + intensity * 0.5, 0.3, "lowpass");
    }

    crash(): void {
        this.burst(90, 1.6, 1.6, "lowpass");
        this.burst(900, 0.8, 0.9, "bandpass");
        this.burst(3200, 0.4, 0.5, "highpass");
    }
}
