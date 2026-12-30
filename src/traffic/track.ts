/** Exact ground track of straight legs and rounded corners, for aircraft that follow a script. */
import { ahead, bearingTo, distanceTo, wrapDegrees, type Corner } from "../route/geometry";
import type { GroundPoint, Pose } from "../route/geometry";

const DEGREES = Math.PI / 180;

interface Piece {
    from: Pose;
    start: number;
    length: number;
    /** 0 on a straight leg, positive to the right. */
    radius: number;
}

export interface TrackPoint extends Pose {
    /** Turns to the right per metre in radians; negative to the left. */
    curvature: number;
}

export class Track {
    readonly length: number;
    private readonly pieces: Piece[] = [];
    /** Distance at which each corner has been rounded, or passed when it is the first or last. */
    private readonly passed: number[] = [0];

    constructor(corners: Corner[]) {
        let from: GroundPoint = corners[0];
        let length = 0;
        const add = (pose: Pose, size: number, radius: number) => {
            if (size < 0.01) return;
            this.pieces.push({ from: pose, start: length, length: size, radius });
            length += size;
        };
        for (let index = 1; index < corners.length; index++) {
            const corner = corners[index];
            const next = corners[index + 1];
            const heading = bearingTo(from, corner);
            const range = distanceTo(from, corner);
            const turn = next ? wrapDegrees(bearingTo(corner, next) - heading) : 0;
            const lead = corner.radius * Math.tan((Math.abs(turn) / 2) * DEGREES);
            if (lead > range + 0.01) throw new Error(`Corner ${index} is too tight`);
            add({ ...from, heading }, range - lead, 0);
            const entry = ahead(corner, heading, -lead);
            const radius = Math.sign(turn) * corner.radius;
            add({ ...entry, heading }, Math.abs(turn) * DEGREES * corner.radius, radius);
            from = next ? ahead(corner, heading + turn, lead) : corner;
            this.passed.push(length);
        }
        this.length = length;
    }

    distanceOf(corner: number): number {
        return this.passed[corner];
    }

    at(distance: number): TrackPoint {
        const { pieces } = this;
        let piece = pieces[0];
        for (const each of pieces) {
            if (each.start > distance) break;
            piece = each;
        }
        const { from, radius } = piece;
        const along = distance - piece.start;
        if (radius === 0 || along > piece.length) {
            const heading = from.heading + (radius === 0 ? 0 : piece.length / radius / DEGREES);
            return { ...ahead(from, heading, along), heading, curvature: 0 };
        }
        const sweep = along / radius / DEGREES;
        const centre = ahead(from, from.heading + 90, radius);
        const heading = from.heading + sweep;
        return { ...ahead(centre, heading - 90, radius), heading, curvature: 1 / radius };
    }
}
