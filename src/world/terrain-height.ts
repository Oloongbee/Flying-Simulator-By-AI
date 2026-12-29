/** Analytic island height field, evaluated once per heightmap texel. */
import {
    CITY_CENTER,
    HOME_AIRPORT,
    HOME_FLAT_RADIUS,
    NORTH_AIRPORT,
    NORTH_FLAT_RADIUS,
    VALLEY_AIRPORT,
    VALLEY_FLAT_RADIUS,
} from "./layout";
import { fbm, lerp, ridged, smoothstep } from "./noise";

const HOME_ELEVATION = HOME_AIRPORT.elevation;
const VALLEY_ELEVATION = VALLEY_AIRPORT.elevation;
const BAY = { east: -8700, south: 4300, radius: 1500 };

/** Valley axis points away from the runway 34 threshold (bearing 160 degrees). */
export const VALLEY_AXIS = {
    east: Math.sin((160 * Math.PI) / 180),
    south: -Math.cos((160 * Math.PI) / 180),
};
export const VALLEY_HALF_WIDTH = 620;

function smoothMin(a: number, b: number, range: number): number {
    const h = Math.max(range - Math.abs(a - b), 0) / range;
    return Math.min(a, b) - h * h * range * 0.25;
}

/** Signed distance to the coast in metres, positive on land. */
function coastDistance(east: number, south: number): number {
    const warpedEast =
        east + fbm(east / 3800, south / 3800, 4) * 1300 + fbm(east / 700, south / 700, 3) * 160;
    const warpedSouth =
        south +
        fbm(east / 3800 + 40, south / 3800, 4) * 1300 +
        fbm(east / 700 + 9, south / 700, 3) * 160;
    const southShore = 3300 + smoothstep(2500, 12000, Math.abs(east)) * 2200;
    // Capes and inlets on the other three shores so the island does not read as a rectangle.
    const ragged = fbm(east / 7500 + 60, south / 7500, 4) * 5200;
    let distance = smoothMin(southShore - warpedSouth, warpedSouth + 20300 + ragged, 6000);
    distance = smoothMin(distance, warpedEast + 20300 + ragged, 11000);
    distance = smoothMin(distance, 20300 - warpedEast + ragged, 11000);
    const bay = Math.hypot(warpedEast - BAY.east, warpedSouth - BAY.south) - BAY.radius;
    return smoothMin(distance, bay, 600);
}

export interface ValleyPosition {
    /** Metres from the airport centre towards bearing 160. */
    along: number;
    /** Metres from the axis (from the nearest end beyond it). */
    distance: number;
}

export function valleyPosition(east: number, south: number): ValleyPosition {
    const offsetEast = east - VALLEY_AIRPORT.center.x;
    const offsetSouth = south - VALLEY_AIRPORT.center.z;
    const along = offsetEast * VALLEY_AXIS.east + offsetSouth * VALLEY_AXIS.south;
    const clamped = Math.min(7800, Math.max(-3000, along));
    const distance = Math.hypot(
        offsetEast - VALLEY_AXIS.east * clamped,
        offsetSouth - VALLEY_AXIS.south * clamped
    );
    return { along, distance };
}

function carveValley(east: number, south: number, height: number): number {
    const { along, distance } = valleyPosition(east, south);
    if (distance > 5000 || along > 8200) return height;
    let floor = VALLEY_ELEVATION;
    if (along > 600) floor -= (Math.min(along, 7400) - 600) * 0.029;
    if (along < -600) floor += (-600 - along) * 0.025;
    const roughness = fbm(east / 500, south / 500, 3) * 40;
    const side = Math.max(0, distance - VALLEY_HALF_WIDTH);
    const envelope = floor + side * 0.3 + roughness * smoothstep(0, 500, side);
    // Hollows beside the valley are filled only close to it, so no terrace shows further out.
    const lifted = lerp(Math.max(height, floor + side * 0.06), height, smoothstep(300, 1400, side));
    const walls = Math.min(lifted, envelope);
    const carved = lerp(floor, walls, smoothstep(0, 450, side));
    return lerp(carved, height, smoothstep(6600, 8200, along));
}

/** Keeps the extended centrelines of the home runway clear of anything near a 3 degree slope. */
function clearHomeApproach(east: number, south: number, height: number): number {
    const beyond = Math.abs(east) - HOME_AIRPORT.runwayLength / 2;
    if (beyond <= 0 || beyond > 9000) return height;
    const lateral = Math.max(0, Math.abs(south) - (350 + beyond * 0.12));
    const limit = HOME_ELEVATION + beyond * 0.012 + lateral * 0.2;
    return height > limit ? lerp(limit, height, smoothstep(7000, 9000, beyond)) : height;
}

/** Raises a flat cape out of the coast for the northern airport. */
function northCape(east: number, south: number, height: number): number {
    const { center, elevation } = NORTH_AIRPORT;
    // Longer along the runway than across it.
    const range = Math.hypot(east - center.x, (south - center.z) * 1.35);
    const [flat, end] = [NORTH_FLAT_RADIUS, NORTH_FLAT_RADIUS + 1000];
    if (range > end) return height;
    const ragged = range + fbm(east / 600, south / 600, 3) * 260 * smoothstep(flat, end, range);
    return lerp(elevation, height, smoothstep(flat + 75, end - 200, ragged));
}

export function terrainHeight(east: number, south: number): number {
    return northCape(east, south, naturalHeight(east, south));
}

function naturalHeight(east: number, south: number): number {
    const coast = coastDistance(east, south);
    if (coast <= 0) {
        // Continuous through zero so the bilinear shoreline has no stair steps.
        return (
            Math.max(coast * 0.035, -2.5) -
            smoothstep(70, 500, -coast) * 14 -
            smoothstep(300, 4000, -coast) * 45
        );
    }
    const inland = smoothstep(0, 1800, coast);
    const fromHome = Math.hypot(east, south);
    let height =
        Math.min(coast * 0.035, 1.6) +
        smoothstep(40, 180, coast) * 2 +
        inland * 10 +
        (fbm(east / 1500, south / 1500, 4) * 16 + fbm(east / 330, south / 330, 3) * 2.5) *
            smoothstep(100, 1200, coast);

    const hills = smoothstep(2800, 8000, fromHome) * smoothstep(200, 2500, coast);
    if (hills > 0) {
        const shape = Math.max(0, fbm(east / 3600 + 11, south / 3600 + 5, 5) + 0.12);
        height += hills * shape * shape * 620;
    }

    const warpEast = fbm(east / 6000 + 3, south / 6000, 4) * 2400;
    const warpSouth = fbm(east / 6000, south / 6000 + 7, 4) * 2400;
    const northness = smoothstep(3200, 11500, -(south + warpSouth * 0.8));
    const mountains = northness * smoothstep(200, 4200, coast);
    if (mountains > 0) {
        const crest = ridged((east + warpEast) / 5600, (south + warpSouth) / 5600, 6);
        const massif = 0.75 + 0.45 * fbm(east / 9000 + 21, south / 9000, 3);
        height += mountains * (90 + Math.pow(crest, 1.55) * 1500 * massif);
    }
    if (height > 1380) height = 1380 + (height - 1380) * 0.35;

    const cityRange = Math.hypot(east - CITY_CENTER.east, south - CITY_CENTER.south);
    if (cityRange < 2500) {
        const flat = Math.min(coast * 0.035, 4) + smoothstep(0, 900, coast) * 6;
        height = lerp(flat, height, smoothstep(1200, 2500, cityRange));
    }

    height = clearHomeApproach(east, south, height);
    height = carveValley(east, south, height);

    if (fromHome < HOME_FLAT_RADIUS + 1300) {
        height = lerp(
            HOME_ELEVATION,
            height,
            smoothstep(HOME_FLAT_RADIUS + 75, HOME_FLAT_RADIUS + 1300, fromHome)
        );
    }
    const fromValley = Math.hypot(east - VALLEY_AIRPORT.center.x, south - VALLEY_AIRPORT.center.z);
    if (fromValley < VALLEY_FLAT_RADIUS + 700) {
        height = lerp(
            VALLEY_ELEVATION,
            height,
            smoothstep(VALLEY_FLAT_RADIUS + 75, VALLEY_FLAT_RADIUS + 700, fromValley)
        );
    }
    return height;
}
