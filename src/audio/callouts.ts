/** Radio altitude callouts: which one is due, and speaking it with a voice on this computer. */

export interface Callout {
    text: string;
    /** Spoken form. */
    speech: string;
}

const HEIGHTS: [number, string][] = [
    [500, "五百"],
    [400, "四百"],
    [300, "三百"],
    [200, "二百"],
    [100, "一百"],
    [50, "五十"],
    [40, "四十"],
    [30, "三十"],
    [20, "二十"],
    [10, "十"],
];
const RETARD_HEIGHT = 20;

export class CalloutTracker {
    private previous = 0;

    reset(heightFeet: number): void {
        this.previous = heightFeet;
    }

    /** Returns the callout crossed while descending since the last call, if any. */
    update(heightFeet: number, verticalSpeed: number, throttle: number): Callout | null {
        const previous = this.previous;
        this.previous = heightFeet;
        if (verticalSpeed > -50 || heightFeet >= previous) return null;
        const crossed = (level: number) => previous > level && heightFeet <= level;
        if (crossed(RETARD_HEIGHT) && throttle > 0.05) {
            return { text: "收油门", speech: "收油门" };
        }
        const hit = HEIGHTS.find(([level]) => crossed(level));
        return hit ? { text: `离地 ${hit[0]} 英尺`, speech: hit[1] } : null;
    }
}

/** Only voices installed locally are used, so nothing leaves the computer. */
export function speak(text: string, volume: number, rate = 1.3): boolean {
    const synthesis = globalThis.speechSynthesis;
    const voice = synthesis
        ?.getVoices()
        .find((item) => item.localService && item.lang.replace("_", "-").startsWith("zh-CN"));
    if (!voice) return false;
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.voice = voice;
    utterance.lang = voice.lang;
    utterance.rate = rate;
    utterance.volume = Math.min(1, volume);
    synthesis.cancel();
    synthesis.speak(utterance);
    return true;
}
