/** Small WebAudio helpers: looping noise, oscillators and click-free parameter changes. */

export function createNoiseBuffer(context: AudioContext, seconds = 3): AudioBuffer {
    const buffer = context.createBuffer(1, context.sampleRate * seconds, context.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    return buffer;
}

export function loopNoise(context: AudioContext, buffer: AudioBuffer): AudioBufferSourceNode {
    const source = context.createBufferSource();
    source.buffer = buffer;
    source.loop = true;
    source.start(0, Math.random() * buffer.duration);
    return source;
}

export function oscillator(
    context: AudioContext,
    type: OscillatorType,
    frequency: number
): OscillatorNode {
    const node = context.createOscillator();
    node.type = type;
    node.frequency.value = frequency;
    node.start();
    return node;
}

export function gain(context: AudioContext, value = 0): GainNode {
    const node = context.createGain();
    node.gain.value = value;
    return node;
}

export function filter(
    context: AudioContext,
    type: BiquadFilterType,
    frequency: number,
    quality = 0.8
): BiquadFilterNode {
    const node = context.createBiquadFilter();
    node.type = type;
    node.frequency.value = frequency;
    node.Q.value = quality;
    return node;
}

export function chain(...nodes: AudioNode[]): void {
    for (let i = 0; i < nodes.length - 1; i++) nodes[i].connect(nodes[i + 1]);
}

export function glide(param: AudioParam, value: number, context: AudioContext, time = 0.05): void {
    param.setTargetAtTime(value, context.currentTime, time);
}

/** Transparent below 0.7, then a soft knee that never exceeds 0.89. */
export function createCeiling(context: AudioContext): WaveShaperNode {
    const curve = new Float32Array(2049);
    for (let i = 0; i < curve.length; i++) {
        const input = (i / (curve.length - 1)) * 2 - 1;
        const level = Math.abs(input);
        const limited = level < 0.7 ? level : 0.7 + 0.19 * Math.tanh((level - 0.7) / 0.19);
        curve[i] = Math.sign(input) * limited;
    }
    const shaper = context.createWaveShaper();
    shaper.curve = curve;
    return shaper;
}
