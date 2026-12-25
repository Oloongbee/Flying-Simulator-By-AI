import type { AircraftState } from "../../core/types";
import { approach } from "./gauge";

/** Vacuum driven gyro rotor: spins up with the engine pump and topples slowly without it. */
export class Gyro {
    spool = -1;

    update(state: AircraftState, delta: number): number {
        const target = state.engine.revolutionsPerMinute > 400 ? 1 : 0;
        if (this.spool < 0) this.spool = target;
        this.spool = approach(this.spool, target, delta, target ? 6 : 45);
        return this.spool;
    }

    /** 0 while the rotor is fast enough, rising to 1 as it stops. */
    get topple(): number {
        return Math.min(1, Math.max(0, (0.7 - this.spool) / 0.7));
    }
}
