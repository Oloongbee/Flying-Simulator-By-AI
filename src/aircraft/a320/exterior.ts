// Airbus A320 airframe in the colours of the fictional Qingyu Air (青屿航空).
import { Vector3 } from "three";
import type { AircraftExterior } from "../../core/types.ts";
import { buildAirliner } from "../airliner/index.ts";
import type { AirlinerConfig, GearLegSpec } from "../airliner/types.ts";

const DEEP = "#0d3f5c";
const TEAL = "#139c9a";
const FOAM = "#8fd6d0";

const mainLeg = (side: -1 | 1): GearLegSpec => ({
    wheel: side < 0 ? 1 : 2,
    pivot: new Vector3(side * 3.8, -0.9, 0.94),
    axle: new Vector3(side * 3.8, -2.73, 0.94),
    retract: { axis: "roll", angle: -side * 1.47 },
    axles: [0],
});

const config: AirlinerConfig = {
    // z, half width, top, bottom, height of the widest point
    fuselage: [
        [-16.9, 0.03, -0.25, -0.31, -0.28],
        [-16.75, 0.4, 0.07, -0.62, -0.26],
        [-16.35, 0.76, 0.42, -0.92, -0.21],
        [-15.7, 1.13, 0.86, -1.2, -0.11],
        [-14.9, 1.44, 1.42, -1.4, 0],
        [-14.0, 1.68, 1.86, -1.53, 0.12],
        [-12.7, 1.89, 2.14, -1.63, 0.24],
        [-11.0, 1.975, 2.27, -1.68, 0.3],
        [-4.0, 1.975, 2.275, -1.675, 0.3],
        [4.0, 1.975, 2.275, -1.675, 0.3],
        [8.0, 1.97, 2.275, -1.64, 0.32],
        [11.0, 1.82, 2.27, -1.18, 0.55],
        [14.0, 1.44, 2.22, -0.3, 0.98],
        [17.0, 0.93, 2.1, 0.62, 1.38],
        [19.5, 0.46, 1.91, 1.14, 1.53],
        [20.7, 0.27, 1.8, 1.3, 1.55],
    ],
    cockpitWindows: [
        [
            [-15.72, 3],
            [-14.98, 3],
            [-14.76, 33],
            [-15.45, 41],
        ],
        [
            [-15.4, 45],
            [-14.71, 37],
            [-14.28, 53],
            [-14.8, 64],
        ],
        [
            [-14.62, 36],
            [-14.2, 38],
            [-13.86, 49],
            [-13.86, 57],
            [-14.18, 52],
        ],
    ],
    insideCut: -11.3,
    bellyFairing: { from: -6.2, to: 6.8, halfWidth: 2.08, top: -0.75, bottom: -2.08 },
    wing: {
        // x, y, leading edge z, chord
        stations: [
            [1.9, -1.0, -3.3, 6.3],
            [6.4, -0.6, -1.0, 4.05],
            [17.0, 0.33, 4.4, 1.55],
        ],
        thickness: 0.115,
        flaps: [
            [2.1, 6.4],
            [6.4, 12.9],
        ],
        ailerons: [[13.0, 16.2]],
        slats: [
            [2.5, 4.7],
            [6.8, 16.6],
        ],
        spoilers: [3.0, 12.6],
        spoilerPanels: 5,
        flapTracks: [4.6, 8.4, 12.0],
        winglet: [
            [17.4, 0.45, 4.75, 1.35],
            [17.68, 0.8, 5.15, 1.1],
            [17.82, 1.45, 5.65, 0.92],
            [17.9, 2.75, 6.75, 0.45],
        ],
    },
    tailplane: {
        stations: [
            [0.9, 0.95, 14.9, 4.0],
            [6.2, 1.5, 18.6, 1.35],
        ],
        thickness: 0.09,
    },
    fin: { root: [2.0, 12.0, 6.3], tip: [8.46, 18.4, 1.9], fillet: 2.6 },
    engines: { centres: [new Vector3(5.75, -1.75, -3.2)], radius: 1.1, length: 4.3 },
    gear: {
        legs: [
            {
                wheel: 0,
                pivot: new Vector3(0, -1.35, -11.7),
                axle: new Vector3(0, -2.92, -11.7),
                retract: { axis: "pitch", angle: 1.6 },
                axles: [0],
            },
            mainLeg(-1),
            mainLeg(1),
        ],
        wheelRadius: 0.57,
        noseWheelRadius: 0.38,
        tyreWidth: 0.36,
        halfTrack: 0.36,
        staticCompression: 0.22,
    },
    livery: {
        yMin: -1.75,
        yMax: 2.35,
        paint(sheet) {
            // Sea swoosh sweeping up from the belly into the tail.
            sheet.fill(
                [
                    [4, -1.75],
                    [9, -1.0],
                    [12.5, 0.4],
                    [15.5, 2.35],
                    [20.7, 2.35],
                    [20.7, -1.75],
                ],
                DEEP
            );
            sheet.line(
                [
                    [2.5, -1.45],
                    [8.5, -0.65],
                    [12, 0.75],
                    [14.6, 2.35],
                ],
                TEAL,
                0.36
            );
            sheet.line(
                [
                    [1.5, -1.2],
                    [8, -0.3],
                    [11.4, 1.05],
                    [13.6, 2.35],
                ],
                FOAM,
                0.12
            );
            for (let z = -10.4; z < 12.2; z += 0.533) {
                if (Math.abs(z + 1.1) > 0.3 && Math.abs(z - 0.1) > 0.3) {
                    sheet.window(z, 0.66, 0.23, 0.33);
                }
            }
            for (const z of [-11.35, 13.0]) sheet.door(z, 0.45, 0.84, 1.85);
            for (const z of [-1.1, 0.1]) sheet.door(z, 0.62, 0.55, 1.05);
            sheet.text("青屿航空  QINGYU AIR", -4.4, 1.43, 0.82, DEEP);
            sheet.text("B-320Q", 9.6, 1.25, 0.56, DEEP);
        },
        paintFin(context, x, y) {
            context.fillStyle = DEEP;
            context.fillRect(0, 0, 512, 512);
            const wave = (height: number, width: number, colour: string) => {
                context.strokeStyle = colour;
                context.lineWidth = width;
                context.beginPath();
                context.moveTo(x(9), y(height));
                context.bezierCurveTo(
                    x(15),
                    y(height - 0.6),
                    x(16),
                    y(height + 3.4),
                    x(21),
                    y(height + 3.6)
                );
                context.stroke();
            };
            wave(2.9, 62, TEAL);
            wave(3.8, 14, FOAM);
            wave(1.7, 10, "#f1f3f4");
        },
    },
    flapRange: { first: 10, full: 35 },
    halo: 2,
};

export function createExterior(): AircraftExterior {
    return buildAirliner(config);
}
