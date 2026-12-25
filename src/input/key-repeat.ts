/** Held adjustment keys act once at once, then repeat and speed up. */

export const REPEATING_KEYS = [
    "BracketLeft",
    "BracketRight",
    "Minus",
    "Equal",
    "Semicolon",
    "Quote",
];

const DELAY = 0.4;
const INTERVAL = 0.12;
const FAST_AFTER = 1.5;

export class KeyRepeat {
    private readonly held = new Map<string, { time: number; next: number }>();

    update(delta: number, keys: Set<string>, fire: (code: string, fast: boolean) => void): void {
        for (const code of REPEATING_KEYS) {
            if (!keys.has(code)) {
                this.held.delete(code);
                continue;
            }
            const key = this.held.get(code);
            if (!key) {
                this.held.set(code, { time: 0, next: DELAY });
                fire(code, false);
                continue;
            }
            key.time += delta;
            if (key.time >= key.next) {
                key.next += INTERVAL;
                fire(code, key.time > FAST_AFTER);
            }
        }
    }
}
