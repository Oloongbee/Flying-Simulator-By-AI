/** Darkening of the screen edges when a fighter pilot holds high load for a while. */
import { element } from "../ui/dom";

/** Load factor the pilot bears without any effect. */
const TOLERATED = 5.5;

export class GreyOut {
    readonly root = element("div");
    private strain = 0;

    constructor() {
        Object.assign(this.root.style, {
            position: "fixed",
            inset: "0",
            pointerEvents: "none",
            background: "radial-gradient(ellipse at center, transparent 30%, #000 85%)",
            opacity: "0",
        });
    }

    reset(): void {
        this.strain = 0;
        this.root.style.opacity = "0";
    }

    /** Builds over a few seconds above the tolerated load and clears quickly below it. */
    update(loadFactor: number, delta: number): void {
        const excess = loadFactor - TOLERATED;
        const change = excess > 0 ? (excess / 12) * delta : -0.6 * delta;
        this.strain = Math.max(0, Math.min(0.85, this.strain + change));
        this.root.style.opacity = this.strain.toFixed(2);
    }
}
