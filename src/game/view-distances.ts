/** Camera distances that grow with the aircraft; the Cessna keeps its hand-tuned values. */
import type { AircraftSpec } from "../core/types";
import { isLight } from "./aircraft-profile";

export function viewDistances(spec: AircraftSpec) {
    if (isLight(spec)) {
        return {
            chase: 14,
            tower: { x: 40, y: 24, z: 190 },
            framing: 14,
            flyby: 1,
            lookUp: 0.8,
            shake: 1,
            menu: { radius: 17, height: 3.6, aside: 5.5 },
        };
    }
    const size = Math.max(spec.wingSpan, spec.length);
    const menu = size / 11.5;
    return {
        chase: spec.chaseDistance,
        tower: { x: 60, y: 32, z: 260 },
        framing: spec.chaseDistance * 0.75,
        flyby: spec.chaseDistance / 20,
        lookUp: spec.height * 0.1,
        // Heavy airframes barely rattle.
        shake: Math.max(0.15, Math.sqrt(1111 / spec.typicalMass)),
        menu: { radius: 17 * menu, height: 3.2 * menu, aside: 6 * menu },
    };
}
