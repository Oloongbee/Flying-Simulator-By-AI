/** A380 instrument panel: the large displays, standby instrument, gear and autobrake. */
import { box } from "../cockpit/geometry";
import type { CockpitOptions } from "../cockpit-options";
import { createGearPanel } from "../a320/cockpit-main";
import type { Deck } from "../flightdeck/deck";
import { FACE_BOTTOM, PANEL_HALF_WIDTH } from "../flightdeck/glareshield";
import { createScreens } from "../flightdeck/screens";
import { createPortraitScreens, freeScreen, onSurface } from "./cockpit-screens";

const SCREEN = 0.176;

export function createMainPanel(deck: Deck, options: CockpitOptions): void {
    const { batch, materials } = deck;
    const surface = deck.surface({
        from: [-0.62, -0.765],
        to: [FACE_BOTTOM, -0.76],
        width: PANEL_HALF_WIDTH * 2,
        density: 1600,
    });
    const { paint } = surface;
    const placements = [onSurface("engine", surface, 0, 0.01, SCREEN)];
    for (const side of [-1, 1]) {
        placements.push(
            onSurface("primary", surface, side * 0.63, 0.01, SCREEN),
            onSurface("navigation", surface, side * 0.418, 0.01, SCREEN),
            freeScreen("information", [side * 0.93, -0.44, -0.61], -side * 0.55, 0.17)
        );
        paint.frame(side * 0.525, -0.14, 0.32, 0.044);
        paint.text(side * 0.525, -0.133, side < 0 ? "CAPT" : "F/O", 0.012);
        paint.text(side * 0.525, -0.153, "PFD/ND XFR   CONSOLE   FLOOR", 0.01);
        // Retractable keyboard table in front of each pilot.
        batch.add(box(0.42, 0.022, 0.1, 0.008), materials.plastic, [side * 0.53, -0.66, -0.72]);
        batch.add(box(0.12, 0.008, 0.012, 0.003), materials.metal, [side * 0.53, -0.66, -0.667]);
    }
    createPortraitScreens(deck, options, placements);
    createScreens(deck, "airbus", options, [
        { kind: "standby", surface, x: -0.215, y: 0.062, size: 0.09 },
    ]);
    paint.text(-0.215, -0.012, "CHR    UTC    ET", 0.009);
    paint.disc(-0.215, -0.078, 0.042, "#101214");
    paint.text(-0.215, -0.066, "10:24", 0.018, "#ffd27a");
    paint.text(-0.215, -0.092, "00:36", 0.012, "#ffd27a");
    createGearPanel(deck, surface);
}
