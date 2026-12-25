// Boeing 747-400 airframe in the colours of the fictional Canghai Airlines (沧海航空).
import { Vector3 } from "three";
import type { AircraftExterior } from "../../core/types.ts";
import { buildAirliner } from "../airliner/index.ts";
import type { AirlinerConfig, GearLegSpec } from "../airliner/types.ts";

const NAVY = "#122a56";
const AZURE = "#2f79c4";
const FOAM = "#e9f1f7";

const wingLeg = (side: -1 | 1): GearLegSpec => ({
    wheel: side < 0 ? 1 : 2,
    pivot: new Vector3(side * 5.5, -1.45, 0.2),
    axle: new Vector3(side * 5.5, -4.28, 0.2),
    retract: { axis: "roll", angle: -side * 1.45 },
    axles: [-0.74, 0.74],
});

const bodyLeg = (side: -1 | 1): GearLegSpec => ({
    wheel: side < 0 ? 1 : 2,
    pivot: new Vector3(side * 1.9, -2.3, 3.0),
    axle: new Vector3(side * 1.9, -4.28, 3.0),
    retract: { axis: "pitch", angle: 1.57 },
    axles: [-0.74, 0.74],
});

const config: AirlinerConfig = {
    // z, half width, top, bottom, height of the widest point
    fuselage: [
        [-31.5, 0.05, 0.25, 0.15, 0.2],
        [-31.3, 0.75, 1.1, -0.55, 0.2],
        [-30.8, 1.35, 2.15, -1.15, 0.22],
        [-30.0, 1.95, 3.35, -1.75, 0.25],
        [-29.0, 2.45, 4.3, -2.2, 0.3],
        [-27.6, 2.83, 4.82, -2.55, 0.33],
        [-25.5, 3.13, 4.95, -2.76, 0.38],
        [-22.0, 3.25, 4.95, -2.85, 0.4],
        [-13.0, 3.25, 4.95, -2.85, 0.4],
        [-9.0, 3.25, 4.62, -2.85, 0.4],
        [-5.5, 3.25, 3.95, -2.85, 0.4],
        [-2.0, 3.25, 3.65, -2.85, 0.4],
        [8.0, 3.25, 3.65, -2.85, 0.4],
        [16.0, 3.2, 3.65, -2.7, 0.45],
        [22.0, 2.75, 3.62, -1.65, 0.95],
        [28.0, 1.95, 3.52, -0.15, 1.7],
        [34.0, 1.05, 3.25, 1.25, 2.3],
        [39.1, 0.36, 2.85, 2.15, 2.5],
    ],
    cockpitWindows: [
        [
            [-29.75, 3],
            [-29.05, 3],
            [-28.9, 19],
            [-29.6, 22],
        ],
        [
            [-29.55, 24.5],
            [-28.85, 21.5],
            [-28.45, 33],
            [-29.05, 38],
        ],
        [
            [-28.75, 22],
            [-28.2, 24],
            [-27.95, 31],
            [-28.35, 33],
        ],
    ],
    insideCut: -25.2,
    bellyFairing: { from: -13.5, to: 9.5, halfWidth: 3.5, top: -1.2, bottom: -3.35 },
    wing: {
        stations: [
            [3.0, -1.75, -12.6, 16.4],
            [12.4, -0.55, -4.4, 9.5],
            [31.5, 1.8, 12.7, 3.9],
        ],
        thickness: 0.1,
        flaps: [
            [3.5, 10.4],
            [13.2, 21.8],
        ],
        ailerons: [
            [10.5, 13.1],
            [22.0, 29.0],
        ],
        slats: [
            [4.0, 10.4],
            [13.0, 19.6],
            [22.0, 30.8],
        ],
        spoilers: [4.6, 21.2],
        spoilerPanels: 6,
        flapTracks: [6.2, 9.4, 15.2, 18.8],
        winglet: [
            [31.78, 2.1, 13.5, 3.2],
            [31.98, 2.55, 14.3, 2.5],
            [32.2, 3.9, 16.4, 1.15],
        ],
    },
    tailplane: {
        stations: [
            [1.6, 1.9, 27.2, 8.8],
            [11.1, 3.05, 36.3, 2.4],
        ],
        thickness: 0.085,
    },
    fin: { root: [3.3, 23.6, 12.4], tip: [14.5, 34.9, 4.1], fillet: 4.5 },
    engines: {
        centres: [new Vector3(11.7, -2.0, -6.5), new Vector3(20.8, -1.0, 2.5)],
        radius: 1.45,
        length: 5.6,
    },
    gear: {
        legs: [
            {
                wheel: 0,
                pivot: new Vector3(0, -2.3, -24),
                axle: new Vector3(0, -4.28, -24),
                retract: { axis: "pitch", angle: 1.6 },
                axles: [0],
            },
            wingLeg(-1),
            wingLeg(1),
            bodyLeg(-1),
            bodyLeg(1),
        ],
        wheelRadius: 0.62,
        noseWheelRadius: 0.62,
        tyreWidth: 0.47,
        halfTrack: 0.56,
        staticCompression: 0.28,
    },
    livery: {
        yMin: -2.9,
        yMax: 5.0,
        paint(sheet) {
            // Dark blue belly line that rises into the tail.
            sheet.fill(
                [
                    [-31.5, -0.55],
                    [14, -0.55],
                    [22, 1.0],
                    [29, 5],
                    [39.1, 5],
                    [39.1, -2.9],
                    [-31.5, -2.9],
                ],
                "#d3d9de"
            );
            const sweep: [number, number][] = [
                [-31.5, -0.25],
                [13, -0.25],
                [21, 1.3],
                [27, 5],
            ];
            sheet.fill(
                [
                    [-31.5, -0.7],
                    [15, -0.7],
                    [23, 0.6],
                    [30, 5],
                    [27, 5],
                    [21, 1.3],
                    [13, -0.25],
                    [-31.5, -0.25],
                ],
                NAVY
            );
            sheet.fill(
                [
                    [15, -0.7],
                    [39.1, -0.7],
                    [39.1, 5],
                    [30, 5],
                    [23, 0.6],
                ],
                NAVY
            );
            sheet.line(
                sweep.map(([z, y]) => [z, y + 0.16]),
                AZURE,
                0.14
            );
            for (let z = -24; z < 24; z += 0.54) sheet.window(z, 0.95, 0.25, 0.38);
            for (let z = -24.4; z < -9.6; z += 0.54) sheet.window(z, 3.42, 0.24, 0.36);
            for (const z of [-25.2, -15.6, -3.6, 8.4, 20]) sheet.door(z, 0.72, 1.07, 1.95);
            sheet.door(-13.2, 3.2, 0.95, 1.6);
            sheet.text("沧海航空  CANGHAI", -14, 2.15, 1.55, NAVY);
            sheet.text("B-7474", 16.6, 2.25, 0.9, NAVY);
        },
        paintFin(context, x, y) {
            context.fillStyle = NAVY;
            context.fillRect(0, 0, 512, 512);
            // Stylised breaking wave.
            const swell = (lift: number, colour: string) => {
                context.fillStyle = colour;
                context.beginPath();
                context.moveTo(x(19), y(4.4 + lift));
                context.bezierCurveTo(
                    x(30),
                    y(4 + lift),
                    x(31),
                    y(11.5 + lift),
                    x(36),
                    y(11 + lift)
                );
                context.bezierCurveTo(
                    x(39),
                    y(10.8 + lift),
                    x(39),
                    y(8 + lift),
                    x(35.5),
                    y(8.6 + lift)
                );
                context.bezierCurveTo(x(37), y(6 + lift), x(39), y(5.5 + lift), x(41), y(6 + lift));
                context.lineTo(x(41), y(2));
                context.lineTo(x(19), y(2));
                context.fill();
            };
            swell(1.0, FOAM);
            swell(0.2, AZURE);
            swell(-1.4, NAVY);
        },
    },
    flapRange: { first: 1, full: 30 },
    halo: 3,
};

export function createExterior(): AircraftExterior {
    return buildAirliner(config);
}
