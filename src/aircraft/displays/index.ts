/** Cockpit screens shared by all glass cockpits. */
import { paintBoeingEngine } from "./engine-boeing";
import { paintAirbusEngine } from "./engine-airbus";
import { paintProlineEngine } from "./engine-proline";
import { createScreen, type Painter } from "./kit";
import { createNavigationPainter } from "./navigation";
import { paintAirbusPfd } from "./pfd-airbus";
import { paintBoeingPfd } from "./pfd-boeing";
import { paintProlinePfd } from "./pfd-proline";
import { createStandbyPainter } from "./standby";
import { createSystemPainter } from "./system";
import type { CockpitDisplay, DisplayOptions, DisplayStyle } from "./types";

export type { CockpitDisplay, DisplayOptions, DisplayStyle } from "./types";

const PRIMARY: Record<DisplayStyle, Painter> = {
    airbus: paintAirbusPfd,
    boeing: paintBoeingPfd,
    proline: paintProlinePfd,
};
const ENGINE: Record<DisplayStyle, Painter> = {
    airbus: paintAirbusEngine,
    boeing: paintBoeingEngine,
    proline: paintProlineEngine,
};

/** Primary, navigation and engine screens of the Pro Line 21 are 8:10, everything else square. */
const tall = (style: DisplayStyle): number => (style === "proline" ? 1000 : 800);

export const createPrimaryFlightDisplay = (options: DisplayOptions): CockpitDisplay =>
    createScreen(800, tall(options.style), 30, PRIMARY[options.style]);

export const createNavigationDisplay = (options: DisplayOptions): CockpitDisplay =>
    createScreen(800, tall(options.style), 10, createNavigationPainter(options));

/** Engine parameters, flap/slat, gear and spoiler status, warnings. */
export const createEngineDisplay = (options: DisplayOptions): CockpitDisplay =>
    createScreen(800, tall(options.style), 8, ENGINE[options.style]);

/** Systems page below the engine display: fuel, surfaces, wheels, doors. */
export const createSystemDisplay = (options: DisplayOptions): CockpitDisplay =>
    createScreen(800, 800, 5, createSystemPainter(options.style));

/** Small integrated standby instrument: attitude, speed, altitude. */
export const createStandbyDisplay = (options: DisplayOptions): CockpitDisplay =>
    createScreen(512, 512, 10, createStandbyPainter(options.style));
