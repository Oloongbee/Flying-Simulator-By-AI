/** Car park, road bridge to the mainland and the piles of the approach lights. */
import { BoxGeometry } from "three";
import { MeshBuilder, placement } from "../scenery/builder";
import { addCar } from "../scenery/models";
import type { ObstacleGrid } from "../scenery/obstacles";
import { createRandom } from "../scenery/random";
import type { Site } from "./buildings";
import * as plan from "./plan";

function carPark(site: Site): void {
    const random = createRandom(77);
    const colors = [0xd8d8d8, 0x2b2f34, 0xa8322a, 0x2a4f86, 0x8d9296, 0xf0f0f0];
    for (let u = -912; u < -482; u += 5) {
        for (const v of [695, 715, 745, 765]) {
            if (random() < 0.4) continue;
            const color = colors[Math.floor(random() * colors.length)];
            site.placed(u + 2.5, v, v % 2 === 0 ? 0 : 180, 1, () => addCar(site.solid, color));
        }
    }
    site.block(-700, 730, 430, 76, 0, 1.6);
}

/** Road bridge from the harbor island to the mainland, in world coordinates. */
export function buildCauseway(obstacles: ObstacleGrid): MeshBuilder {
    const solid = new MeshBuilder();
    const coast = plan.CAUSEWAY[plan.CAUSEWAY.length - 1][1];
    const deckAt = (south: number): number => 3.5 + Math.min(1, (south - coast) / 300) * 4.5;
    for (let i = 0; i + 1 < plan.CAUSEWAY.length; i++) {
        const [fromEast, fromSouth] = plan.CAUSEWAY[i];
        const [toEast, toSouth] = plan.CAUSEWAY[i + 1];
        const run = Math.hypot(toEast - fromEast, toSouth - fromSouth);
        const yaw = Math.atan2(toEast - fromEast, toSouth - fromSouth);
        const pieces = Math.ceil(run / 150);
        for (let piece = 0; piece < pieces; piece++) {
            const t = (piece + 0.5) / pieces;
            const east = fromEast + (toEast - fromEast) * t;
            const south = fromSouth + (toSouth - fromSouth) * t;
            const top = i + 2 === plan.CAUSEWAY.length ? deckAt(south) : plan.DECK;
            const rise =
                i + 2 === plan.CAUSEWAY.length
                    ? deckAt(fromSouth + (toSouth - fromSouth) * (piece / pieces)) -
                      deckAt(fromSouth + (toSouth - fromSouth) * ((piece + 1) / pieces))
                    : 0;
            const length = run / pieces + 1;
            const pitch = Math.atan2(rise, length);
            const along = (width: number, height: number, side: number, lift: number) => {
                const offsetEast = Math.cos(yaw) * side;
                const offsetSouth = -Math.sin(yaw) * side;
                const turn = placement(east + offsetEast, top + lift, south + offsetSouth, 0, yaw);
                turn.multiply(placement(0, 0, 0, pitch));
                return { geometry: new BoxGeometry(width, height, length), turn };
            };
            for (const [width, height, side, lift, color] of [
                [14, 1.2, 0, -0.61, 0x77797a],
                [0.4, 1, -6.8, 0.5, 0xc9c6bc],
                [0.4, 1, 6.8, 0.5, 0xc9c6bc],
            ]) {
                const { geometry, turn } = along(width, height, side, lift);
                solid.add(geometry, color, turn);
            }
            obstacles.add(east, south, 14, length, yaw, 0, top - 0.3);
            for (const offset of [-0.25, 0.25]) {
                const x = east + Math.sin(yaw) * length * offset;
                const z = south + Math.cos(yaw) * length * offset;
                solid.box(x, -4, z, 9, top + 2.8, 2.5, 0x9a9890, yaw);
            }
        }
    }
    return solid;
}

/** Piles carrying the approach lights over the water, 900 m before each threshold. */
function approachPiles(site: Site): void {
    const half = plan.RUNWAY.uMax;
    for (const sign of [-1, 1]) {
        for (let distance = 30; distance <= 900; distance += 30) {
            const u = sign * (half + distance);
            if (Math.abs(u) < 2320) continue;
            const width = distance === 300 ? 32 : 7;
            site.box(u, 0, -0.35, 0.5, 0.3, width, 0xb5632a);
            for (const v of [-width / 2 + 0.5, width / 2 - 0.5]) {
                site.cylinder(u, v, -plan.DECK - 3, 0.25, 0.25, plan.DECK + 2.7, 0x8d9296, 5);
            }
        }
    }
}

export function buildLandside(site: Site): void {
    carPark(site);
    approachPiles(site);
}
