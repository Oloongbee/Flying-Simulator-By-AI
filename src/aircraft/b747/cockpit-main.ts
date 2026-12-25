/** 747 instrument panel: displays, standby instrument, landing gear and autobrake selector. */
import type { CockpitOptions } from "../cockpit-options";
import type { Deck } from "../flightdeck/deck";
import { FACE_BOTTOM, PANEL_HALF_WIDTH } from "../flightdeck/glareshield";
import { LAMP } from "../flightdeck/indicators";
import { createGearLever } from "../flightdeck/levers";
import { createScreens, ScreenPlacement } from "../flightdeck/screens";
import type { Surface } from "../flightdeck/surface";

const SCREEN = 0.176;

function createGearPanel(deck: Deck, surface: Surface): void {
    const { batch, materials, indicators } = deck;
    const { paint } = surface;
    paint.frame(0.22, 0.005, 0.15, 0.3);
    paint.rect(0.22, 0.114, 0.11, 0.032, "#101214", 0.003);
    paint.text(0.22, 0.088, "GEAR  STATUS", 0.0095);
    for (let index = 0; index < 3; index++) {
        indicators.lamp(surface, 0.19 + index * 0.03, 0.114, 0.022, 0.018, 0.001, ({ state }) => {
            if (state.gearPosition > 0.99) return LAMP.green;
            return state.gearPosition > 0.01 ? LAMP.amber : LAMP.off;
        });
    }
    createGearLever(deck, surface, 0.228, -0.02);
    paint.text(0.22, -0.092, "AUTOBRAKES", 0.011);
    ["RTO", "OFF", "1", "2", "3", "MAX"].forEach((text, index) => {
        const angle = -1.9 + index * 0.76;
        paint.text(0.22 + Math.sin(angle) * 0.045, -0.13 + Math.cos(angle) * 0.026, text, 0.009);
    });
    surface.knob(batch, materials.plastic, materials.white, 0.22, -0.135, 0.018, 0.022);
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
        paint.frame(side * 0.537, -0.108, 0.4, 0.072);
        paint.text(side * 0.537, -0.09, "INBD DSPL      NAV      AIR DATA      EIU", 0.01);
        for (const x of [-0.15, -0.05, 0.05, 0.15]) {
            surface.knob(
                batch,
                materials.plastic,
                materials.white,
                side * 0.537 + x,
                -0.125,
                0.012
            );
        }
        for (const x of [0.11, 0.31, 0.768, 0.82]) {
            paint.screw(side * x, -0.15);
            paint.screw(side * x, 0.145);
        }
        paint.line(side * 0.31, -0.165, side * 0.31, 0.165, "#4d443a", 0.003);
        paint.text(side * 0.79, 0.02, "CHR", 0.012);
        surface.knob(batch, materials.darkMetal, materials.white, side * 0.79, -0.015, 0.016);
    }
    // Standby column: heading and clock under the standby instrument.
    paint.text(-0.218, -0.033, "STBY RMI", 0.01);
    paint.disc(-0.218, -0.092, 0.048, "#0c0e10");
    for (let tick = 0; tick < 36; tick++) {
        const angle = (tick * Math.PI) / 18;
        const inner = tick % 3 === 0 ? 0.032 : 0.038;
        paint.line(
            -0.218 + Math.sin(angle) * inner,
            -0.092 + Math.cos(angle) * inner,
            -0.218 + Math.sin(angle) * 0.044,
            -0.092 + Math.cos(angle) * 0.044
        );
    }
    paint.text(-0.218, -0.072, "N", 0.012);
    paint.line(-0.218, -0.117, -0.218, -0.079, "#ffb640", 0.003);
    createGearPanel(deck, surface);
    createScreens(deck, "boeing", options, screens);
}
