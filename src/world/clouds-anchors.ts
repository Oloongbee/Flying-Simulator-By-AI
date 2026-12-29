/** Cumulus that stand still above the thermals of a glider flight. */
import { type Cluster, createCloudField } from "./clouds-field";

export interface CloudAnchor {
    east: number;
    south: number;
    radius: number;
}

/** Drifting clouds are cleared from this area so that every cloud there marks a thermal. */
export const ANCHOR_AREA = 7000;

let anchored: Cluster[] | null = null;

export function setCloudAnchors(anchors: CloudAnchor[] | null): void {
    if (!anchors) {
        anchored = null;
        return;
    }
    const shapes = createCloudField().filter((cluster) => cluster.radius < 420);
    anchored = anchors.map((anchor, index) => ({
        ...shapes[index % shapes.length],
        east: anchor.east,
        south: anchor.south,
    }));
}

export const anchoredClouds = () => anchored;
