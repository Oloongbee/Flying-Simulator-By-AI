/** Spoken messages one after the other, with their subtitles. */

export type MessageKind = "tower" | "crew" | "cabin";

export interface Message {
    kind: MessageKind;
    speaker: string;
    text: string;
    /** Spoken form, where it differs from the text. */
    speech?: string;
}

/** Messages that wait longer than this many seconds are out of date. */
const PATIENCE = 14;
const PAUSE = 0.6;

export class MessageQueue {
    /** Called when a message begins. */
    onBegin: ((message: Message) => void) | null = null;
    current: Message | null = null;
    private readonly waiting: { message: Message; age: number }[] = [];
    private remaining = 0;

    clear(): void {
        this.current = null;
        this.waiting.length = 0;
        this.remaining = 0;
    }

    /** The tower goes before everything that has not begun yet. */
    add(message: Message): void {
        const entry = { message, age: 0 };
        const first = this.waiting.findIndex((each) => each.message.kind === "cabin");
        if (message.kind === "cabin" || first < 0) this.waiting.push(entry);
        else this.waiting.splice(first, 0, entry);
    }

    /** `delta` in seconds of real time. */
    update(delta: number): void {
        for (const entry of this.waiting) entry.age += delta;
        this.remaining -= delta;
        if (this.remaining > 0) return;
        if (this.current) {
            this.current = null;
            this.remaining = PAUSE;
            return;
        }
        while (this.waiting.length > 0) {
            const { message, age } = this.waiting.shift()!;
            if (age > PATIENCE) continue;
            this.current = message;
            this.remaining = duration(message);
            this.onBegin?.(message);
            return;
        }
    }
}

/** Long enough to read and to be spoken. */
export function duration({ text, kind }: Message): number {
    return Math.max(3, 1.2 + text.length * 0.2) + (kind === "cabin" ? 1 : 0);
}

const DIGITS = ["洞", "幺", "两", "三", "四", "五", "六", "拐", "八", "九"];

/** Digits as they are spoken on the radio in Chinese. */
export const radioDigits = (text: string) => text.replace(/\d/g, (digit) => DIGITS[Number(digit)]);
