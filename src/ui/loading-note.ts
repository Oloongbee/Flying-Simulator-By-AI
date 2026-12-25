/** Small centred notice shown while something is being built on the main thread. */
import { element } from "./dom";

export class LoadingNote {
    readonly root = element("div", "note");

    constructor() {
        this.root.hidden = true;
    }

    during(text: string, action: () => void): void {
        this.root.textContent = text;
        this.root.hidden = false;
        // Let the notice paint before the main thread is busy.
        setTimeout(() => {
            try {
                action();
            } finally {
                this.root.hidden = true;
            }
        }, 30);
    }
}
