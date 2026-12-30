/** Key dispatch: menus, views and overlays here, aircraft controls in key-actions. */
import type { ViewMode } from "../core/types";
import type { PadCommand } from "../input/gamepad";
import { pressFlightKey } from "./key-actions";
import type { Game } from "./game";

const VIEWS: ViewMode[] = ["cockpit", "chase", "tower", "flyby"];

export function pressKey(game: Game, code: string): void {
    const { rig, hud, menus } = game;
    if (code === "Escape" || code === "KeyP") {
        if (!game.flying) {
            if (menus.current === "office") game.showMainMenu();
            else if (menus.current === "controls" || menus.current === "settings") menus.back();
            else if (menus.current !== "main") menus.showMain();
        } else if (menus.current === "settings" || menus.current === "controls") {
            menus.back();
        } else {
            game.setPaused(!game.paused);
        }
        return;
    }
    if (!game.flying || game.paused) return;
    const walking = rig.view === "cabin";
    if (code === "Digit5") {
        game.setView(walking ? "cockpit" : "cabin");
    } else if (code === "KeyC") {
        game.setView(VIEWS[(VIEWS.indexOf(rig.view) + 1) % VIEWS.length]);
    } else if (code === "Digit6") {
        hud.showHint(game.warp.next(game.session), 3);
    } else if (code.startsWith("Digit")) {
        const view = VIEWS[Number(code.slice(5)) - 1];
        if (view) game.setView(view);
    } else if (code === "KeyV") {
        rig.recentre();
    } else if (code === "KeyM") {
        const pointer = game.pointer;
        pointer.yokeEnabled = !pointer.yokeEnabled;
        pointer.yoke.aileron = pointer.yoke.elevator = 0;
        const state = pointer.yokeEnabled ? "打开（右键拖动转头）" : "关闭";
        hud.showHint(`鼠标驾驶盘：${state}`, 3);
    } else if (code === "KeyN") {
        game.toggleMap();
    } else if (code === "KeyH") {
        hud.toggle();
    } else if (code === "Backspace") {
        game.restart();
    } else if (walking) {
        // The flight controls are out of reach.
        if (code === "KeyE" && game.captain.useSeat()) game.setView("cockpit");
        else if (code === "KeyX") game.captain.toggleCrouch();
    } else {
        const result = pressFlightKey(game.session, code);
        if (result?.click) game.audio.click();
        if (result?.message) hud.showHint(result.message, 3);
    }
}

const PAD_KEYS: Record<PadCommand, string> = {
    flapsDown: "KeyF",
    flapsUp: "KeyR",
    parkingBrake: "KeyB",
    view: "KeyC",
    pause: "KeyP",
    gear: "KeyJ",
    speedBrake: "KeyU",
    autopilot: "KeyZ",
    approach: "KeyX",
};

export function pressPad(game: Game, command: PadCommand): void {
    pressKey(game, PAD_KEYS[command]);
}
