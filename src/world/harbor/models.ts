/** Cheap parked airliners and ground vehicles; local frame with -Z forward, ground at y = 0. */
import { BufferGeometry, CylinderGeometry, Float32BufferAttribute } from "three";
import { placement, type MeshBuilder } from "../scenery/builder";

const WHITE = 0xe9ebec;
const GREY = 0xa9adb0;

/** Slab whose planform is the quadrilateral `outline` ([x, z] pairs, any winding). */
function slab(outline: number[][], bottom: number, thickness: number): BufferGeometry {
    const area = outline.reduce((sum, [x, z], index) => {
        const [nextX, nextZ] = outline[(index + 1) % outline.length];
        return sum + x * nextZ - nextX * z;
    }, 0);
    const ring = area < 0 ? outline : [...outline].reverse();
    const low = ring.map(([x, z]) => [x, bottom, z]);
    const high = ring.map(([x, z]) => [x, bottom + thickness, z]);
    const faces = [high, [...low].reverse()];
    for (let i = 0; i < ring.length; i++) {
        const next = (i + 1) % ring.length;
        faces.push([low[i], low[next], high[next], high[i]]);
    }
    const positions = faces.flatMap((face) => [0, 1, 2, 0, 2, 3].flatMap((i) => face[i]));
    const geometry = new BufferGeometry();
    geometry.setAttribute("position", new Float32BufferAttribute(positions, 3));
    geometry.computeVertexNormals();
    return geometry;
}

/** About 37 m long with 35 m span at scale 1. */
export function addAirliner(builder: MeshBuilder, accent: number): void {
    const tube = (z: number, front: number, back: number, length: number, y = 3.4): void =>
        builder.add(
            new CylinderGeometry(back, front, length, 10, 1),
            WHITE,
            placement(0, y, z, Math.PI / 2)
        );
    tube(-1, 2, 2, 24);
    tube(-14.8, 1.3, 2, 3.6);
    tube(-17.5, 0.25, 1.3, 1.8, 3.2);
    tube(15.5, 2, 0.5, 9, 3.8);
    for (const side of [-1, 1]) {
        const wing = [
            [0, -5],
            [side * 17.5, 3],
            [side * 17.5, 5],
            [0, 3],
        ];
        builder.add(slab(wing, 2.3, 0.35), GREY, placement(0, 0, 0));
        const tail = [
            [0, 14],
            [side * 6.5, 18.5],
            [side * 6.5, 19.8],
            [0, 18],
        ];
        builder.add(slab(tail, 4.2, 0.2), GREY, placement(0, 0, 0));
        builder.add(
            new CylinderGeometry(0.95, 1.1, 4.4, 8),
            accent,
            placement(side * 5.8, 1.6, -3.4, Math.PI / 2)
        );
        builder.box(side * 3.8, 0, 1, 0.5, 2.4, 1.1, 0x202224);
    }
    builder.box(0, 0, -11.5, 0.35, 1.6, 0.8, 0x202224);
    // Fin: a slab in the side view, laid upright.
    const fin = [
        [12, 0],
        [17.5, 6.8],
        [19.8, 6.8],
        [18.8, 0],
    ].map(([z, height]) => [height, z]);
    builder.add(slab(fin, -0.18, 0.36), accent, placement(0, 4.8, 0, 0, 0, Math.PI / 2));
    // Window band.
    builder.box(0, 3.7, -1, 4.04, 0.35, 23, 0x44515c);
    builder.box(0, 4, -15.6, 2.2, 0.6, 1.2, 0x1d242b);
}

export type VehicleKind = "fuel" | "tug" | "carts" | "bus";

export function addVehicle(builder: MeshBuilder, kind: VehicleKind): void {
    const wheels = (z: number, half = 1.1): void => {
        for (const side of [-1, 1]) {
            builder.box(side * half, 0, z, 0.3, 0.8, 0.8, 0x18191a);
        }
    };
    if (kind === "fuel") {
        builder.box(0, 0.6, -3.2, 2.4, 1.9, 2, 0xe0a51c);
        builder.add(
            new CylinderGeometry(1.25, 1.25, 5.6, 10),
            0xd9dcdd,
            placement(0, 2, 1.1, Math.PI / 2)
        );
        [-3.2, 0.4, 2.8].forEach((z) => wheels(z));
    } else if (kind === "tug") {
        builder.box(0, 0.4, 0, 2.6, 0.9, 4.6, 0xd8b21e);
        builder.box(0, 1.3, -1.2, 1.8, 0.9, 1.4, 0x2a323a);
        [-1.5, 1.5].forEach((z) => wheels(z, 1.3));
    } else if (kind === "carts") {
        builder.box(0, 0.4, -5.5, 1.5, 1.1, 2.4, 0xd8b21e);
        for (const z of [-2.4, 0.4, 3.2]) {
            builder.box(0, 0.5, z, 1.7, 0.25, 2.3, 0x5a6066);
            builder.box(0, 0.75, z, 1.5, 1.1, 1.9, 0x9aa4ac);
            wheels(z, 0.8);
        }
    } else {
        builder.box(0, 0.45, 0, 2.9, 2.6, 11, 0xdfe3e6);
        builder.box(0, 1.6, 0, 2.94, 1, 9.8, 0x2b3a46);
        [-3.8, 3.8].forEach((z) => wheels(z, 1.4));
    }
}
