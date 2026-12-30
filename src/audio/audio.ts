/** Sound system facade. Everything is synthesised; starts on the first user gesture. */
import { AIRCRAFT_SPECS } from "../core/aircraft-specs";
import { CLEAR_SKY, OVERCAST_DEPTH } from "../core/sky";
import type {
    AircraftSpec,
    AircraftState,
    SkyConditions,
    SoundPlace,
    SurfaceKind,
} from "../core/types";
import { speak, type Callout } from "./callouts";
import { CabinSound } from "./cabin-sound";
import { EffectSounds } from "./effects";
import { EngineSound } from "./engine-sound";
import { chain, createCeiling, createNoiseBuffer, filter, gain, glide } from "./nodes";
import { RainSound } from "./rain-sound";
import { SystemSounds } from "./system-sounds";
import { TurbineSound } from "./turbine-sound";
import { VarioSound } from "./vario-sound";

export interface AudioListenerInfo {
    inside: boolean;
    /** Metres from the camera to the aircraft. */
    distance: number;
    /** Metres per second, positive while the aircraft recedes (fly-by view only). */
    recedingSpeed: number;
    /** Where the captain is in the cabin; null in the other views. */
    cabin: SoundPlace | null;
    /** Sine of the angle between the line of sight and the length of the aircraft's right side. */
    facing: number;
}

interface Graph {
    context: AudioContext;
    master: GainNode;
    muffle: BiquadFilterNode;
    space: GainNode;
    noise: AudioBuffer;
    /** Silenced for turbine aircraft. */
    pistonBus: GainNode;
    engine: EngineSound;
    effects: EffectSounds;
    systems: SystemSounds;
    rain: RainSound;
    vario: VarioSound;
    cabin: CabinSound;
    turbines: Map<string, TurbineSound>;
}

export class GameAudio {
    private graph: Graph | null = null;
    private volume = 0.8;
    private paused = false;
    private spec: AircraftSpec = AIRCRAFT_SPECS.c172;
    private sky: SkyConditions = CLEAR_SKY;

    constructor() {
        const start = () => this.start();
        window.addEventListener("pointerdown", start);
        window.addEventListener("keydown", start);
    }

    private start(): void {
        if (this.graph) {
            if (!this.paused && this.graph.context.state === "suspended") {
                void this.graph.context.resume();
            }
            return;
        }
        if (typeof AudioContext === "undefined") return;
        const context = new AudioContext();
        const master = gain(context, this.volume);
        const compressor = context.createDynamicsCompressor();
        chain(master, compressor, createCeiling(context), context.destination);
        const muffle = filter(context, "lowpass", 1600, 0.5);
        const space = gain(context, 1);
        chain(muffle, space, master);
        const noise = createNoiseBuffer(context);
        const pistonBus = gain(context, 1);
        pistonBus.connect(muffle);
        const engine = new EngineSound(context, noise, pistonBus);
        const effects = new EffectSounds(context, noise, muffle);
        const systems = new SystemSounds(context, noise, muffle, (level) => effects.thud(level));
        const turbines = new Map<string, TurbineSound>();
        // Past the muffling filter: the drumming is on the cabin skin itself.
        const rain = new RainSound(context, noise, master);
        const vario = new VarioSound(context, master);
        const cabin = new CabinSound(context, noise, master);
        this.graph = {
            cabin,
            rain,
            vario,
            context,
            master,
            muffle,
            space,
            noise,
            pistonBus,
            engine,
            effects,
            systems,
            turbines,
        };
        this.setAircraft(this.spec);
    }

    /** Switches the engine voices and the warnings to another aircraft. */
    setAircraft(spec: AircraftSpec): void {
        this.spec = spec;
        const graph = this.graph;
        if (!graph) return;
        const { context, muffle, noise, turbines, pistonBus, systems, effects } = graph;
        const piston = spec.engineKind === "piston";
        pistonBus.gain.value = piston ? 1 : 0;
        if (!piston && spec.engineKind !== "none" && !turbines.has(spec.id)) {
            turbines.set(spec.id, new TurbineSound(context, noise, muffle, spec));
        }
        for (const [id, sound] of turbines) sound.bus.gain.value = id === spec.id ? 1 : 0;
        systems.reset();
        effects.setAircraft(spec);
    }

    setSky(sky: SkyConditions): void {
        this.sky = { ...sky };
    }

    autopilotDisconnect(): void {
        this.graph?.systems.autopilotDisconnect();
    }

    callout(callout: Callout, voice: boolean): void {
        if (voice && speak(callout.speech, this.volume)) return;
        this.graph?.systems.beep();
    }

    /** `level` 0 … 1; an announcement starts with a chime, a transmission with a hiss. */
    announce(speech: string, cabin: boolean, level: number, voice: boolean): void {
        if (!this.graph) return;
        if (cabin) this.graph.cabin.chime(level);
        else this.graph.cabin.squelch(this.graph.noise);
        if (!voice) return;
        // The voice waits until the chime has faded.
        const begin = () => !this.paused && speak(speech, this.volume * level, 1.15);
        if (cabin) setTimeout(begin, 1000);
        else begin();
    }

    setVolume(volume: number): void {
        this.volume = volume;
        if (this.graph) glide(this.graph.master.gain, volume, this.graph.context);
    }

    setPaused(paused: boolean): void {
        this.paused = paused;
        const context = this.graph?.context;
        if (paused) globalThis.speechSynthesis?.cancel();
        if (!context) return;
        if (paused) void context.suspend();
        else void context.resume();
    }

    update(
        state: AircraftState,
        surface: SurfaceKind,
        braking: number,
        listener: AudioListenerInfo,
        delta: number,
        climb: number | null = null
    ): void {
        if (!this.graph || this.paused) return;
        this.graph.vario.update(climb, delta);
        const { context, muffle, space, engine, effects } = this.graph;
        const doppler = 340 / (340 + Math.max(-120, Math.min(120, listener.recedingSpeed)));
        const attenuation = listener.inside ? 1 : 1.3 / (1 + listener.distance / 45);
        const { cabin } = listener;
        // Ahead of the engines it is quiet and dull, behind them the jets roar.
        const dull = cabin ? 700 + 500 * cabin.engines + 700 * cabin.behind : 1500;
        glide(muffle.frequency, listener.inside ? dull : 9000, context, 0.1);
        this.graph.cabin.update(cabin, state.indicatedAirspeed);
        glide(space.gain, attenuation, context, 0.1);
        const turbine = this.graph.turbines.get(this.spec.id);
        if (turbine) {
            const level = cabin ? 0.45 + 0.55 * cabin.engines + 0.4 * cabin.behind : 1;
            turbine.place(level, cabin ? cabin.side * listener.facing * 0.6 : 0);
            turbine.update(state.engines, doppler, listener.inside);
            this.graph.systems.update(this.spec, state, delta);
        } else {
            engine.update(state.engine, doppler, context.currentTime);
        }
        effects.update(state, surface, braking, delta);
        const { rain, ceiling } = this.sky;
        const clearAbove = ceiling !== null && state.position.y > ceiling + OVERCAST_DEPTH / 2;
        this.graph.rain.update(clearAbove ? 0 : rain, state.indicatedAirspeed, listener.inside);
    }

    click(): void {
        this.graph?.effects.click();
    }

    touchdown(sinkRate: number): void {
        this.graph?.effects.chirp(Math.min(1, sinkRate / 500));
    }

    crash(): void {
        this.graph?.effects.crash();
    }
}
