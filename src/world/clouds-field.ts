/** Placement of the cumulus clusters; pure data shared by drawing and the white-out query. */
import { createRandom, smoothstep } from "./noise";

export const CLOUD_BASE = 1500;
/** The field repeats with this period as it drifts. */
export const CLOUD_PERIOD = 52000;
const CLUSTER_COUNT = 230;

export interface Puff {
    /** Offset from the cluster centre; y is above the cloud base. */
    x: number;
    y: number;
    z: number;
    size: number;
    variant: number;
}

export interface Cluster {
    east: number;
    south: number;
    radius: number;
    height: number;
    puffs: Puff[];
}

export function createCloudField(): Cluster[] {
    const random = createRandom(4711);
    const clusters: Cluster[] = [];
    while (clusters.length < CLUSTER_COUNT) {
        const east = (random() - 0.5) * CLOUD_PERIOD;
        const south = (random() - 0.5) * CLOUD_PERIOD;
        const radius = 220 + Math.pow(random(), 2) * 820;
        const crowded = clusters.some(
            (other) =>
                Math.hypot(other.east - east, other.south - south) < (other.radius + radius) * 1.25
        );
        if (crowded) continue;
        const height = radius * (0.45 + random() * 0.45);
        const stretch = 0.7 + random() * 0.9;
        const heading = random() * Math.PI;
        const puffs: Puff[] = [];
        const count = Math.round(14 + radius / 24);
        for (let i = 0; i < count; i++) {
            const angle = random() * Math.PI * 2;
            const out = Math.sqrt(random()) * (i < count * 0.6 ? 0.95 : 0.55);
            const along = Math.cos(angle) * out * radius * stretch;
            const across = (Math.sin(angle) * out * radius) / stretch;
            // Lower ring of broad puffs, smaller turrets stacked over the middle.
            const lift = i < count * 0.6 ? random() * 0.15 : 0.25 + random() * (1 - out);
            const size = radius * (0.25 + 0.3 * (1 - out) * (0.6 + random() * 0.6));
            puffs.push({
                x: Math.cos(heading) * along - Math.sin(heading) * across,
                y: size * 0.34 + lift * height,
                z: Math.sin(heading) * along + Math.cos(heading) * across,
                size,
                variant: Math.floor(random() * 4),
            });
        }
        clusters.push({ east, south, radius, height, puffs });
    }
    return clusters;
}

export function wrap(value: number): number {
    return value - Math.round(value / CLOUD_PERIOD) * CLOUD_PERIOD;
}

export function cloudDensity(
    clusters: Cluster[],
    drift: { x: number; z: number },
    x: number,
    y: number,
    z: number
): number {
    if (y < CLOUD_BASE - 40 || y > CLOUD_BASE + 1500) return 0;
    let density = 0;
    for (const cluster of clusters) {
        const offsetX = wrap(x - cluster.east - drift.x);
        const offsetZ = wrap(z - cluster.south - drift.z);
        const reach = cluster.radius * 2;
        if (Math.abs(offsetX) > reach || Math.abs(offsetZ) > reach) continue;
        for (const puff of cluster.puffs) {
            const distance = Math.hypot(
                offsetX - puff.x,
                (y - CLOUD_BASE - puff.y) * 1.3,
                offsetZ - puff.z
            );
            density += 1 - smoothstep(puff.size * 0.35, puff.size * 0.85, distance);
        }
        if (density >= 1) break;
    }
    return Math.min(1, density) * smoothstep(CLOUD_BASE - 40, CLOUD_BASE + 60, y);
}
