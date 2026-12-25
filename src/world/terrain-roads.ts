/** Road network and village positions. Pure data, no DOM. */

export interface GroundPoint {
    east: number;
    south: number;
}

export const VILLAGES: ReadonlyArray<{ east: number; south: number; radius: number }> = [
    { east: 3400, south: 1500, radius: 380 },
    { east: -3300, south: 1300, radius: 300 },
    { east: -2500, south: -2600, radius: 330 },
    { east: 4200, south: -2300, radius: 300 },
    { east: 8200, south: 900, radius: 420 },
    { east: -9500, south: -1800, radius: 340 },
    { east: 12500, south: -3000, radius: 360 },
    { east: -13500, south: 800, radius: 300 },
    { east: 1200, south: -5200, radius: 260 },
    { east: 14500, south: 2000, radius: 300 },
];

/** Control points; the first road leaves from behind the home apron. */
const ROAD_CONTROLS: ReadonlyArray<ReadonlyArray<[number, number]>> = [
    [
        [-60, 330],
        [-500, 620],
        [-1800, 900],
        [-3300, 1300],
        [-5000, 1900],
        [-6200, 2500],
        [-7000, 2600],
    ],
    [
        [-60, 330],
        [700, 560],
        [2000, 1100],
        [3400, 1500],
        [5600, 1300],
        [8200, 900],
        [11500, 1400],
        [14500, 2000],
        [17000, 1200],
    ],
    [
        [-7000, 2600],
        [-8200, 500],
        [-9500, -1800],
        [-12000, -900],
        [-13500, 800],
        [-16000, 200],
    ],
    [
        [-7000, 2600],
        [-5200, 100],
        [-3800, -1500],
        [-2500, -2600],
        [-600, -4200],
        [1200, -5200],
    ],
    // Up the valley to the second airport, staying east of its runway.
    [
        [3400, 1500],
        [3900, -200],
        [4200, -2300],
        [7500, -3400],
        [11300, -4500],
        [10700, -6300],
        [10100, -7900],
        [9800, -9300],
        [9550, -10450],
        [9280, -10940],
    ],
    [
        [8200, 900],
        [10500, -900],
        [12500, -3000],
        [11300, -4500],
    ],
];

function catmullRom(a: number, b: number, c: number, d: number, t: number): number {
    return (
        0.5 *
        (2 * b +
            (c - a) * t +
            (2 * a - 5 * b + 4 * c - d) * t * t +
            (3 * b - a - 3 * c + d) * t * t * t)
    );
}

function smoothRoad(controls: ReadonlyArray<[number, number]>, seed: number): GroundPoint[] {
    const points: GroundPoint[] = [];
    for (let i = 0; i < controls.length - 1; i++) {
        const before = controls[Math.max(0, i - 1)];
        const start = controls[i];
        const end = controls[i + 1];
        const after = controls[Math.min(controls.length - 1, i + 2)];
        const length = Math.hypot(end[0] - start[0], end[1] - start[1]);
        const steps = Math.max(2, Math.ceil(length / 90));
        for (let step = 0; step < steps; step++) {
            const t = step / steps;
            // Gentle meander that vanishes at the control points.
            const wander = Math.sin(t * Math.PI) * Math.sin(t * 9 + seed + i) * 45;
            points.push({
                east:
                    catmullRom(before[0], start[0], end[0], after[0], t) +
                    ((start[1] - end[1]) / length) * wander,
                south:
                    catmullRom(before[1], start[1], end[1], after[1], t) +
                    ((end[0] - start[0]) / length) * wander,
            });
        }
    }
    const last = controls[controls.length - 1];
    points.push({ east: last[0], south: last[1] });
    return points;
}

export function createRoads(): GroundPoint[][] {
    return ROAD_CONTROLS.map((controls, index) => smoothRoad(controls, index * 2.1));
}
