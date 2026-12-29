/** Smooth ground tracks: an initial turn, straight legs and rounded corners. */

export interface GroundPoint {
    east: number;
    south: number;
}

export interface Corner extends GroundPoint {
    /** Radius of the turn at this corner, metres. */
    radius: number;
}

export interface Pose extends GroundPoint {
    /** Degrees. */
    heading: number;
}

export interface PathPoint extends GroundPoint {
    /** Metres flown since the start of the path. */
    distance: number;
}

const DEGREES = Math.PI / 180;
const GRAVITY = 9.81;
/** Metres between the points of a finished path. */
const SPACING = 150;
/** Corners sharper than this need another corner. */
const SHARPEST = 125;

export const wrapDegrees = (angle: number): number => ((((angle + 180) % 360) + 360) % 360) - 180;

export const bearingTo = (from: GroundPoint, to: GroundPoint): number =>
    Math.atan2(to.east - from.east, from.south - to.south) / DEGREES;

export const distanceTo = (from: GroundPoint, to: GroundPoint): number =>
    Math.hypot(to.east - from.east, to.south - from.south);

export function ahead(from: GroundPoint, heading: number, distance: number): GroundPoint {
    return {
        east: from.east + Math.sin(heading * DEGREES) * distance,
        south: from.south - Math.cos(heading * DEGREES) * distance,
    };
}

/** Radius of a comfortable turn at an indicated airspeed, metres. */
export function turnRadius(knots: number, altitude: number): number {
    const speed = knots * 0.5144 * (1 + altitude * 5e-5);
    return (speed * speed) / (GRAVITY * Math.tan(21 * DEGREES));
}

class Track {
    readonly points: PathPoint[] = [];

    constructor(private last: GroundPoint) {
        this.points.push({ ...last, distance: 0 });
    }

    private get length(): number {
        return this.points[this.points.length - 1].distance;
    }

    straight(to: GroundPoint): void {
        const from = this.last;
        const length = distanceTo(from, to);
        const steps = Math.ceil(length / SPACING);
        const start = this.length;
        for (let step = 1; step <= steps; step++) {
            const share = step / steps;
            this.points.push({
                east: from.east + (to.east - from.east) * share,
                south: from.south + (to.south - from.south) * share,
                distance: start + length * share,
            });
        }
        this.last = to;
    }

    /** Turns from `heading` by `sweep` degrees, positive to the right. */
    arc(heading: number, sweep: number, radius: number): void {
        const side = Math.sign(sweep) || 1;
        const centre = ahead(this.last, heading + 90 * side, radius);
        const length = Math.abs(sweep) * DEGREES * radius;
        const steps = Math.ceil(length / SPACING);
        const start = this.length;
        for (let step = 1; step <= steps; step++) {
            const share = step / steps;
            const point = ahead(centre, heading + sweep * share - 90 * side, radius);
            this.points.push({ ...point, distance: start + length * share });
            this.last = point;
        }
    }
}

/** Sweep of the first turn until the nose points at `target`; null when it lies inside the turn. */
function firstTurn(start: Pose, side: 1 | -1, radius: number, target: GroundPoint): number | null {
    const centre = ahead(start, start.heading + 90 * side, radius);
    const range = distanceTo(centre, target);
    if (range <= radius * 1.02) return null;
    const leaving = bearingTo(centre, target) + (side * Math.asin(radius / range)) / DEGREES;
    const sweep = (((leaving - start.heading) * side) % 360) + 360;
    const turn = sweep % 360;
    // A hair on the wrong side of the nose is no reason for a full circle.
    return turn > 359 ? 0 : turn * side;
}

/**
 * Path from `start` past the rounded `corners` to the last of them, which is flown over.
 * `turned` is the length of the first turn. Null when a leg is too short for its turns.
 */
export function buildPath(
    start: Pose,
    side: 1 | -1,
    radius: number,
    corners: Corner[]
): { points: PathPoint[]; turned: number } | null {
    const sweep = firstTurn(start, side, radius, corners[0]);
    if (sweep === null) return null;
    const track = new Track(start);
    track.arc(start.heading, sweep, radius);
    const turned = Math.abs(sweep) * DEGREES * radius;
    let from: GroundPoint = track.points[track.points.length - 1];
    for (let index = 0; index + 1 < corners.length; index++) {
        const corner = corners[index];
        const incoming = bearingTo(from, corner);
        const turn = wrapDegrees(bearingTo(corner, corners[index + 1]) - incoming);
        if (Math.abs(turn) > SHARPEST) return null;
        const lead = corner.radius * Math.tan((Math.abs(turn) / 2) * DEGREES);
        const next = distanceTo(corner, corners[index + 1]);
        if (lead > distanceTo(from, corner) || lead > next) return null;
        track.straight(ahead(corner, incoming, -lead));
        if (Math.abs(turn) > 0.5) track.arc(incoming, turn, corner.radius);
        from = track.points[track.points.length - 1];
    }
    track.straight(corners[corners.length - 1]);
    return { points: track.points, turned };
}
