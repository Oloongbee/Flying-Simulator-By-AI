/** Boxes for the cabin: far fewer facets than in the flight deck, because there are thousands. */
import { BoxGeometry, type BufferGeometry } from "three";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";

export function box(width: number, height: number, depth: number, radius = 0): BufferGeometry {
    if (radius <= 0) return new BoxGeometry(width, height, depth);
    return new RoundedBoxGeometry(width, height, depth, 1, radius);
}
