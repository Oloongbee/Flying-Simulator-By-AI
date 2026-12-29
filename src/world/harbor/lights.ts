/** Runway, approach, taxiway and obstruction lights of an island airport, plus its PAPI. */
import { Vector3 } from "three";
import type { LightSpec, PapiSpec } from "../scenery/lights";
import { MAST_HEIGHT, MASTS, TOWER } from "./buildings";
import * as plan from "./plan";

export function islandLights(island: plan.IslandFrame): { lights: LightSpec[]; papi: PapiSpec[] } {
    const at = (u: number, v: number, height = 0.45): Vector3 => {
        const { east, south } = plan.islandToWorld(island, u, v);
        return new Vector3(east, plan.DECK + height, south);
    };
    const lights: LightSpec[] = [];
    const papi: PapiSpec[] = [];
    const half = plan.RUNWAY.uMax;
    const add = (u: number, v: number, color: number, style: Partial<LightSpec> = {}): void => {
        const base = { position: at(u, v), color, size: 0.6, minPixels: 2.2, day: 0.2 };
        lights.push({ ...base, ...style });
    };
    for (let u = -half; u <= half; u += 60) {
        for (const v of [-31.5, 31.5]) add(u, v, 0xfff0cc);
    }
    for (let u = -half + 30; u < half; u += 30) {
        add(u, 1, 0xf4f6ff, { size: 0.35, minPixels: 1.4, day: 0.05 });
    }
    for (const direction of [1, -1]) {
        const threshold = -direction * half;
        const facing = new Vector3(island.forwardEast, 0, island.forwardSouth);
        facing.multiplyScalar(-direction);
        const inset = { facing, backColor: 0x000000, size: 0.4, minPixels: 1.5, day: 0.05 };
        for (let distance = 60; distance <= 900; distance += 60) {
            for (const v of [-13.5, -12, -10.5, 10.5, 12, 13.5]) {
                add(threshold + direction * distance, v, 0xfff4da, inset);
            }
        }
        for (let v = -30; v <= 30; v += 3) {
            add(threshold - direction * 1.5, v, 0x20ff70, {
                backColor: 0xff2414,
                facing,
                minPixels: 2.6,
                day: 0.35,
            });
        }
        for (let distance = 30; distance <= 900; distance += 30) {
            const offsets =
                distance === 300
                    ? [-15, -12, -9, -6, -3, 0, 3, 6, 9, 12, 15]
                    : [-3, -1.5, 0, 1.5, 3];
            for (const v of offsets) {
                const position = at(threshold - direction * distance, v, 0.5);
                add(0, 0, 0xfff4da, { position, facing, backColor: 0x000000 });
            }
        }
        // Left of the landing pilot; the unit next to the runway has the steepest setting.
        [3.5, 3.17, 2.83, 2.5].forEach((transition, unit) => {
            const v = -direction * (45 + unit * 9);
            const position = at(threshold + direction * 420, v, 0.9);
            papi.push({ position, facing, transition });
        });
    }
    const blue = { size: 0.35, minPixels: 1.6, day: 0.08 };
    for (const area of [...plan.TAXIWAYS, ...plan.APRONS]) {
        const alongU = area.uMax - area.uMin > area.vMax - area.vMin;
        const length = alongU ? area.uMax - area.uMin : area.vMax - area.vMin;
        const steps = Math.max(1, Math.round(length / 45));
        for (let step = 0; step <= steps; step++) {
            const t = step / steps;
            for (const side of [0, 1]) {
                const u = alongU
                    ? area.uMin + length * t
                    : [area.uMin - 0.7, area.uMax + 0.7][side];
                const v = alongU
                    ? [area.vMin - 0.7, area.vMax + 0.7][side]
                    : area.vMin + length * t;
                if (v > 36) add(u, v, 0x2458ff, blue);
            }
        }
    }
    const red = { size: 0.8, minPixels: 2.4, day: 0.1 };
    for (const [u, v] of MASTS) {
        add(0, 0, 0xfff0c8, {
            position: at(u, v, MAST_HEIGHT - 0.6),
            size: 2,
            minPixels: 2.4,
            day: 0,
        });
    }
    add(0, 0, 0xff2010, { ...red, position: at(TOWER.u, TOWER.v, TOWER.height + 0.3) });
    add(0, 0, 0xfff2c0, { ...red, position: at(TOWER.u, TOWER.v, 67.4), size: 2, blink: 2.4 });
    return { lights, papi };
}
