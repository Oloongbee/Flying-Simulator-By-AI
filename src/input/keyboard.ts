/** Keyboard state by physical key code, so input methods do not interfere. */

export const GAME_KEYS = new Set([
    "KeyW", "KeyS", "KeyA", "KeyD", "KeyQ", "KeyE", "KeyF", "KeyR", "KeyT", "KeyG", "KeyB",
    "KeyI", "KeyK", "KeyL", "KeyC", "KeyV", "KeyM", "KeyN", "KeyH", "KeyP", "Space", "Escape",
    "Backspace", "Comma", "Period", "ArrowUp", "ArrowDown", "PageUp", "PageDown",
    "Digit1", "Digit2", "Digit3", "Digit4", "Digit5", "Digit6", "KeyJ", "KeyU", "KeyY", "KeyZ", "KeyX", "KeyO",
    "BracketLeft", "BracketRight", "Minus", "Equal", "Semicolon", "Quote", "Enter",
    "ArrowLeft", "ArrowRight", "ShiftLeft", "ShiftRight",
]); // prettier-ignore

export class Keyboard {
    readonly held = new Set<string>();
    /** While false (menus) keys are neither captured nor prevented. */
    active = false;
    onPress: (code: string) => void = () => {};

    constructor() {
        window.addEventListener("keydown", (event) => {
            if (event.ctrlKey || event.metaKey || event.altKey) return;
            if (!GAME_KEYS.has(event.code)) return;
            const menuKey = event.code === "Escape" || event.code === "KeyP";
            if (!this.active && !menuKey) return;
            if (this.active) event.preventDefault();
            if (event.repeat) return;
            if (this.active) this.held.add(event.code);
            this.onPress(event.code);
        });
        window.addEventListener("keyup", (event) => this.held.delete(event.code));
        window.addEventListener("blur", () => this.clear());
    }

    clear(): void {
        this.held.clear();
    }

    /** -1, 0 or +1 from a pair of keys. */
    axis(positive: string, negative: string): number {
        return (this.held.has(positive) ? 1 : 0) - (this.held.has(negative) ? 1 : 0);
    }
}
