/** A320 instrument panel: displays, standby instrument, landing gear and autobrake. */
import { box } from "../cockpit/geometry";
import type { CockpitOptions } from "../cockpit-options";
import type { Deck } from "../flightdeck/deck";
import { FACE_BOTTOM, PANEL_HALF_WIDTH } from "../flightdeck/glareshield";
import { LAMP } from "../flightdeck/indicators";
import { createGearLever } from "../flightdeck/levers";
import { createScreens, ScreenPlacement } from "../flightdeck/screens";
import type { Surface } from "../flightdeck/surface";

const SCREEN = 0.176;

export function createGearPanel(deck: Deck, surface: Surface): void {
    const { batch, materials, indicators } = deck;
    const { paint } = surface;
    paint.frame(0.22, 0.005, 0.15, 0.3);
    ["L", "N", "R"].forEach((wheel, index) => {
        const x = 0.182 + index * 0.038;
        paint.rect(x, 0.112, 0.032, 0.028, "#101214", 0.003);
        paint.text(x, 0.09, wheel, 0.01);
        indicators.lamp(surface, x, 0.117, 0.022, 0.006, 0.001, ({ state }) => {
            if (state.gearPosition > 0.99) return LAMP.green;
            return state.gearPosition > 0.01 ? LAMP.red : LAMP.off;
        });
        indicators.lamp(surface, x, 0.107, 0.008, 0.008, 0.001, ({ state }) =>
            state.gearPosition > 0.99 ? LAMP.green : LAMP.off
        );
    });
    createGearLever(deck, surface, 0.228, -0.02);
    paint.text(0.22, -0.097, "AUTO BRK", 0.012);
    ["LO", "MED", "MAX"].forEach((text, index) => {
        const x = 0.176 + index * 0.044;
        paint.rect(x, -0.128, 0.036, 0.034, "#17191c", 0.003);
        paint.text(x, -0.134, text, 0.011);
        surface.raise(batch, materials.bezel, x, -0.128, 0.036, 0.034, 0.007);
    });
}

export function createMainPanel(deck: Deck, options: CockpitOptions): void {
    const { batch, materials } = deck;
    const surface = deck.surface({
        from: [-0.62, -0.765],
        to: [FACE_BOTTOM, -0.76],
        width: PANEL_HALF_WIDTH * 2,
        density: 1600,
    });
    const { paint } = surface;
    const screens: ScreenPlacement[] = [
        { kind: "engine", surface, x: 0, y: 0.028, size: SCREEN },
        { kind: "standby", surface, x: -0.218, y: 0.042, size: 0.092 },
    ];
    for (const side of [-1, 1]) {
        screens.push(
            { kind: "primary", surface, x: side * 0.645, y: 0.028, size: SCREEN },
            { kind: "navigation", surface, x: side * 0.43, y: 0.028, size: SCREEN }
        );
        // Loudspeaker grille and air outlet under the screens.
        paint.rect(side * 0.75, -0.11, 0.1, 0.07, "#22262b", 0.008);
        for (let slot = 0; slot < 8; slot++) {
            paint.line(
                side * 0.75 - 0.04,
                -0.138 + slot * 0.008,
                side * 0.75 + 0.04,
                -0.138 + slot * 0.008,
                "#07080a",
                0.003
            );
        }
        paint.frame(side * 0.537, -0.105, 0.28, 0.07);
        paint.text(side * 0.537, -0.09, side < 0 ? "CAPT" : "F/O", 0.012);
        paint.text(side * 0.537, -0.118, "PFD/ND XFR   CONSOLE   FLOOR", 0.01);
        for (const x of [-0.11, 0, 0.11]) {
            surface.knob(batch, materials.plastic, materials.white, side * 0.537 + x, -0.146, 0.01);
        }
        for (const x of [-0.82, -0.54, -0.31, -0.11]) paint.screw(side * -x, -0.15);
        paint.line(side * 0.31, -0.165, side * 0.31, 0.165, "#3d4a5a", 0.003);
        // Stowed folding table in front of each pilot.
        batch.add(box(0.38, 0.022, 0.09, 0.008), materials.plastic, [side * 0.53, -0.65, -0.73]);
        batch.add(box(0.12, 0.008, 0.012, 0.003), materials.metal, [side * 0.53, -0.65, -0.682]);
    }
    // Standby column: clock under the standby instrument.
    paint.text(-0.218, -0.035, "CHR    UTC    ET", 0.009);
    paint.disc(-0.218, -0.092, 0.042, "#101214");
    paint.text(-0.218, -0.08, "10:24", 0.018, "#ffd27a");
    paint.text(-0.218, -0.106, "00:36", 0.012, "#ffd27a");
    createGearPanel(deck, surface);
    createScreens(deck, "airbus", options, screens);
}
