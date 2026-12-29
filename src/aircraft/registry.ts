/** Visual model factories of every aircraft type. */
import type { AircraftExterior, AircraftId, Cockpit } from "../core/types";
import * as ask21Cockpit from "./ask21/cockpit";
import * as ask21Exterior from "./ask21/exterior";
import * as a320Cockpit from "./a320/cockpit";
import * as a320Exterior from "./a320/exterior";
import * as a380Cockpit from "./a380/cockpit";
import * as a380Exterior from "./a380/exterior";
import * as b747Cockpit from "./b747/cockpit";
import * as b747Exterior from "./b747/exterior";
import type { CockpitOptions } from "./cockpit-options";
import * as f16Cockpit from "./f16/cockpit";
import * as f16Exterior from "./f16/exterior";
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
    ask21: { ...ask21Exterior, ...ask21Cockpit },
    kingair350: { ...kingairExterior, ...kingairCockpit },
    f16: { ...f16Exterior, ...f16Cockpit },
    a320: { ...a320Exterior, ...a320Cockpit },
    b747: { ...b747Exterior, ...b747Cockpit },
    a380: { ...a380Exterior, ...a380Cockpit },
};
