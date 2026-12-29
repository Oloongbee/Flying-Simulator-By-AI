// Airbus A380-800 airframe in the colours of the fictional Cloud Whale Airlines (云鲸航空).
import { Vector3 } from "three";
import type { AircraftExterior } from "../../core/types.ts";
import { buildAirliner } from "../airliner/index.ts";
import type { AirlinerConfig, GearLegSpec } from "../airliner/types.ts";
import { paintLivery, paintFin } from "./livery.ts";
import { buildFences } from "./fences.ts";

/** Wheel centres stand this far below the CG: ground height less the tyre radius. */
const AXLE = -4.5;

const wingLeg = (side: -1 | 1): GearLegSpec => ({
    wheel: side < 0 ? 1 : 2,
    pivot: new Vector3(side * 6.2, -1.5, 0.3),
    axle: new Vector3(side * 6.2, AXLE, 0.3),
    retract: { axis: "roll", angle: -side * 1.5 },
    axles: [-0.85, 0.85],
});

const bodyLeg = (side: -1 | 1): GearLegSpec => ({
    wheel: side < 0 ? 1 : 2,
    pivot: new Vector3(side * 2.65, -2.1, 3.6),
    axle: new Vector3(side * 2.65, AXLE, 3.6),
    retract: { axis: "pitch", angle: -1.55 },
    axles: [-1.65, 0, 1.65],
});

const config: AirlinerConfig = {
    // z, half width, top, bottom, height of the widest point
    fuselage: [
        [-35.2, 0.05, -0.05, -0.25, -0.15],
        [-35.0, 0.72, 0.6, -0.85, -0.1],
        [-34.4, 1.45, 1.35, -1.45, -0.05],
        [-33.4, 2.17, 2.35, -1.98, 0.1],
        [-32.0, 2.82, 3.6, -2.4, 0.4],
        [-30.0, 3.3, 4.7, -2.72, 0.8],
        [-27.5, 3.52, 5.3, -2.86, 1.05],
        [-24.0, 3.57, 5.5, -2.9, 1.15],
        [-10.0, 3.57, 5.5, -2.9, 1.15],
        [3.0, 3.57, 5.5, -2.9, 1.15],
        [13.0, 3.57, 5.5, -2.85, 1.15],
        [19.0, 3.35, 5.45, -2.25, 1.4],
        [26.0, 2.45, 5.0, -0.6, 2.2],
        [32.0, 1.35, 4.35, 1.25, 2.85],
        [37.5, 0.3, 3.55, 2.85, 3.2],
    ],
    cockpitWindows: [
        [
            [-33.55, 4],
            [-32.85, 4],
            [-32.65, 30],
            [-33.4, 36],
        ],
        [
            [-33.35, 40],
            [-32.6, 34],
            [-32.05, 46],
            [-32.6, 57],
        ],
        [
            [-32.4, 34],
            [-31.8, 37],
            [-31.25, 46],
            [-31.25, 56],
            [-31.85, 51],
        ],
    ],
    insideCut: -28,
    bellyFairing: { from: -13, to: 13, halfWidth: 3.9, top: -0.9, bottom: -3.45 },
    wing: {
        // x, y, leading edge z, chord: a steep inner wing flattening outwards (gull shape).
        stations: [
            [3.4, -1.85, -10.6, 17.8],
            [9.0, -0.95, -6.6, 14.2],
            [14.9, -0.15, -2.3, 10.9],
            [26.0, 0.65, 5.6, 7.6],
            [39.3, 1.55, 15.2, 3.9],
        ],
        thickness: 0.11,
        flaps: [
            [3.8, 13.4],
            [16.4, 24.2],
        ],
        ailerons: [
            [27.3, 31.2],
            [31.4, 34.7],
            [34.9, 38.3],
        ],
        slats: [
            [5.0, 13.6],
            [16.2, 24.4],
            [27.0, 38.6],
        ],
        spoilers: [9.5, 26.5],
        spoilerPanels: 8,
        flapTracks: [6.5, 11.5, 19.0, 23.5],
        // Upper wingtip fence; the lower one is a detail below.
        winglet: [
            [39.62, 1.95, 16.5, 2.8],
            [39.88, 2.85, 18.3, 1.0],
        ],
    },
    tailplane: {
        stations: [
            [1.3, 2.0, 24.3, 10.4],
            [15.2, 3.3, 33.0, 3.8],
        ],
        thickness: 0.09,
    },
    fin: { root: [4.7, 21.6, 13.4], tip: [18.89, 33.4, 4.6], fillet: 4.5 },
    engines: {
        centres: [new Vector3(14.9, -2.6, -4.7), new Vector3(25.7, -1.65, 2.8)],
        radius: 1.82,
        length: 6.4,
    },
    gear: {
        legs: [
            {
                wheel: 0,
                pivot: new Vector3(0, -2.2, -27.9),
                axle: new Vector3(0, AXLE - 0.07, -27.9),
                retract: { axis: "pitch", angle: 1.6 },
                axles: [0],
            },
            wingLeg(-1),
            wingLeg(1),
            bodyLeg(-1),
            bodyLeg(1),
        ],
        wheelRadius: 0.7,
        noseWheelRadius: 0.63,
        tyreWidth: 0.5,
        halfTrack: 0.48,
        staticCompression: 0.3,
    },
    livery: { yMin: -3, yMax: 5.6, paint: paintLivery, paintFin },
    flapRange: { first: 8, full: 33 },
    halo: 3,
    details: buildFences,
};

export function createExterior(): AircraftExterior {
    return buildAirliner(config);
}
