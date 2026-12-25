/** Visual model factories of every aircraft type. */
import type { AircraftExterior, AircraftId, Cockpit } from "../core/types";
import * as a320Cockpit from "./a320/cockpit";
import * as a320Exterior from "./a320/exterior";
import * as b747Cockpit from "./b747/cockpit";
import * as b747Exterior from "./b747/exterior";
import type { CockpitOptions } from "./cockpit-options";
import * as c172Cockpit from "./cockpit";
import * as c172Exterior from "./exterior";
import * as kingairCockpit from "./kingair/cockpit";
import * as kingairExterior from "./kingair/exterior";

export interface AircraftKit {
    createExterior(): AircraftExterior;
    createCockpit(options: CockpitOptions): Cockpit;
}

export const AIRCRAFT_KITS: Record<AircraftId, AircraftKit> = {
    c172: { ...c172Exterior, ...c172Cockpit },
    kingair350: { ...kingairExterior, ...kingairCockpit },
    a320: { ...a320Exterior, ...a320Cockpit },
    b747: { ...b747Exterior, ...b747Cockpit },
};
