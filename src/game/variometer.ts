/** Total energy variometer: height plus speed energy, smoothed; m/s. */
import type { AircraftState } from "../core/types";
import { GRAVITY, KNOT } from "../physics/c172-data";

const SMOOTHING = 1;

export class Variometer {
    value = 0;
    private previous: number | null = null;

    update(state: AircraftState, delta: number): number {
        const speed = state.trueAirspeed * KNOT;
        const energy = state.altitude + (speed * speed) / (2 * GRAVITY);
        if (this.previous !== null && delta > 0) {
            const rate = state.onGround ? 0 : (energy - this.previous) / delta;
            this.value += (rate - this.value) * Math.min(1, delta / SMOOTHING);
        }
        this.previous = energy;
        return this.value;
    }
}
