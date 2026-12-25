/** Test hook exposed in every build. */
import type { AircraftState, ControlInputs, ViewMode } from "../core/types";
import type { Game } from "./game";
import type { ScenarioId, ScenarioOptions } from "./scenarios";

export interface SimulatorHook {
    readonly state: AircraftState;
    readonly controls: ControlInputs;
    startScenario(id: ScenarioId, options?: Partial<ScenarioOptions>): void;
    setView(view: ViewMode): void;
    setPaused(paused: boolean): void;
    step(seconds: number): void;
    setOverride(partial: Partial<ControlInputs> | null): void;
}

declare global {
    interface Window {
        __sim?: SimulatorHook;
    }
}

export function exposeHook(game: Game): void {
    window.__sim = {
        get state() {
            return game.session.state;
        },
        get controls() {
            return game.controls;
        },
        startScenario: (id, options) => game.startScenario(id, options),
        setView: (view) => game.setView(view),
        setPaused: (paused) => game.setPaused(paused),
        step: (seconds) => game.step(seconds),
        setOverride: (partial) => {
            game.session.override = partial;
        },
    };
}
