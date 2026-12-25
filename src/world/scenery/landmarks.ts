/** Recognisable objects for visual navigation. */
import { ConeGeometry, Group, Mesh, MeshLambertMaterial, Vector3 } from "three";
import { isAirportClear } from "./airfield";
import { MeshBuilder, placement } from "./builder";
import type { SceneryContext } from "./index";
import type { LightSpec } from "./lights";
import type { ObstacleGrid } from "./obstacles";

interface Kit {
    builder: MeshBuilder;
    obstacles: ObstacleGrid;
    lights: LightSpec[];
}

function highest(context: SceneryContext, east: number, south: number, reach: number) {
    let best = { x: east, y: context.sampler.heightAt(east, south), z: south };
    for (let x = east - reach; x <= east + reach; x += reach / 10) {
        for (let z = south - reach; z <= south + reach; z += reach / 10) {
            const y = context.sampler.heightAt(x, z);
            if (y > best.y && !isAirportClear(x, z)) {
                best = { x, y, z };
            }
        }
    }
    return best;
}

function church(kit: Kit, x: number, y: number, z: number): void {
    const { builder } = kit;
    builder.box(x, y - 1, z, 26, 11, 12, 0xcfc6b4);
    builder.add(
        new ConeGeometry(9.2, 7, 4),
        0x6b3a30,
        placement(x - 6, y + 13.4, z, 0, Math.PI / 4)
    );
    builder.add(
        new ConeGeometry(9.2, 7, 4),
        0x6b3a30,
        placement(x + 6, y + 13.4, z, 0, Math.PI / 4)
    );
    builder.box(x - 16, y - 1, z, 7, 27, 7, 0xd6cebd);
    builder.add(
        new ConeGeometry(5.4, 15, 4),
        0x46545c,
        placement(x - 16, y + 33.5, z, 0, Math.PI / 4)
    );
    kit.obstacles.add(x, z, 28, 13, 0, y, y + 15);
    kit.obstacles.add(x - 16, z, 7, 7, 0, y, y + 41);
}

function pagoda(kit: Kit, x: number, y: number, z: number): void {
    const { builder } = kit;
    builder.cylinder(x, y - 3, z, 11, 10, 4, 0x8d8a82, 8);
    for (let tier = 0; tier < 6; tier++) {
        const radius = 7 - tier * 0.75;
        const base = y + 1 + tier * 6;
        builder.cylinder(x, base, z, radius, radius, 4.6, 0xb5553c, 8);
        builder.cylinder(x, base + 4.6, z, radius + 2.6, radius - 0.6, 1.4, 0x3c4a4a, 8);
    }
    builder.cylinder(x, y + 37, z, 0.7, 0.1, 7, 0xc2a23a);
    kit.obstacles.add(x, z, 14, 14, 0, y, y + 44);
}

function radioMast(kit: Kit, x: number, y: number, z: number): void {
    const { builder, lights } = kit;
    const height = 90;
    for (let band = 0; band < 9; band++) {
        const width = 3 - band * 0.25;
        builder.box(x, y + band * 10, z, width, 10, width, band % 2 ? 0xd8d6d0 : 0xb03526);
    }
    builder.box(x + 8, y - 1, z, 7, 4, 5, 0xa8a49a);
    kit.obstacles.add(x, z, 3, 3, 0, y, y + height);
    for (const level of [45, 90]) {
        lights.push({
            position: new Vector3(x, y + level + 0.6, z),
            color: 0xff1a0a,
            size: 1.5,
            minPixels: 3,
            day: 0.4,
            blink: level === 90 ? 1.8 : 0,
        });
    }
}

/** Walks south from inland until the sea and builds a lighthouse and a pier there. */
function coast(kit: Kit, context: SceneryContext, east: number): void {
    let south = 600;
    while (south < 20000 && context.sampler.heightAt(east, south) > 0.05) {
        south += 20;
    }
    if (south >= 20000) {
        return;
    }
    const { builder, lights } = kit;
    const z = south - 70;
    const y = context.sampler.heightAt(east, z);
    builder.cylinder(east, y - 1, z, 5, 4.4, 4, 0x8f8b82, 10);
    for (let band = 0; band < 5; band++) {
        const radius = 3.4 - band * 0.28;
        const color = band % 2 ? 0xa8332a : 0xe2dfd6;
        builder.cylinder(east, y + 3 + band * 5, z, radius, radius - 0.28, 5, color, 10);
    }
    builder.cylinder(east, y + 28, z, 2.7, 2.7, 0.4, 0x333638, 10);
    builder.cylinder(east, y + 28.4, z, 1.5, 1.5, 2.4, 0x9fb4bd, 8);
    builder.cylinder(east, y + 30.8, z, 2, 0, 1.8, 0xa8332a, 10);
    kit.obstacles.add(east, z, 8, 8, 0, y, y + 33);
    lights.push({
        position: new Vector3(east, y + 29.6, z),
        color: 0xfff6d0,
        size: 4,
        minPixels: 4,
        day: 0,
        blink: 5,
    });
    const pier = east + 260;
    let shore = south - 400;
    while (shore < south + 1200 && context.sampler.heightAt(pier, shore) > 0.05) {
        shore += 10;
    }
    const length = 160;
    builder.box(pier, 1.6, shore + length / 2 - 12, 6, 0.5, length, 0x7c6a55);
    builder.box(pier, 1.6, shore + length - 16, 26, 0.55, 10, 0x7c6a55);
    for (let offset = 0; offset < length; offset += 14) {
        for (const side of [-2.6, 2.6]) {
            builder.box(pier + side, -3, shore + offset, 0.5, 4.8, 0.5, 0x4c4238);
        }
    }
}

export function createLandmarks(context: SceneryContext, obstacles: ObstacleGrid) {
    const kit: Kit = { builder: new MeshBuilder(), obstacles, lights: [] };
    church(kit, 3330, context.sampler.heightAt(3330, 1420), 1420);
    church(kit, -3350, context.sampler.heightAt(-3350, 1220), 1220);
    const hill = highest(context, -1500, -3200, 1500);
    pagoda(kit, hill.x, hill.y, hill.z);
    const peak = highest(context, 5500, 600, 1800);
    radioMast(kit, peak.x, peak.y, peak.z);
    coast(kit, context, 1400);
    const material = new MeshLambertMaterial({ vertexColors: true, flatShading: true });
    const mesh = new Mesh(kit.builder.build(), material);
    mesh.castShadow = true;
    const group = new Group();
    group.add(mesh);
    return { group, lights: kit.lights };
}
