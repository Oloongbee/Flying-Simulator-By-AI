// White gel-coat tub, canopy, nose deck, seats and the pilot's lap.
import {
    CapsuleGeometry,
    DoubleSide,
    Mesh,
    MeshStandardMaterial,
    Shape,
    ShapeGeometry,
    Vector2,
    Vector3,
} from "three";
import type { PanelContext } from "../cockpit/gauge";
import { box, cylinder, tube, type Triple } from "../cockpit/geometry";
import { rod } from "../exterior/geometry";
import { CANOPY_FRONT, CANOPY_REAR, NOSE_Z, sectionPoint, shell, stations } from "./profile";

export function createTub(context: PanelContext): void {
    const { batch, materials, group } = context;
    const gelCoat = new MeshStandardMaterial({
        color: 0xe6e8e4,
        roughness: 0.55,
        side: DoubleSide,
    });
    const paint = new MeshStandardMaterial({ color: 0xf2f3f0, roughness: 0.25, side: DoubleSide });
    const cloth = new MeshStandardMaterial({ color: 0x2f4a6b, roughness: 0.95 });
    const trousers = new MeshStandardMaterial({ color: 0x3d4148, roughness: 0.95 });
    const strap = new MeshStandardMaterial({ color: 0x8c1d20, roughness: 0.8 });
    const canopy = materials.glass.clone();
    canopy.side = DoubleSide;
    canopy.opacity = 0.05;

    const inside = stations(CANOPY_FRONT, CANOPY_REAR, 0.11);
    batch.add(shell(inside, Math.PI, Math.PI * 2, undefined, 0.97, 24), gelCoat);
    // Nose outside, in front of the canopy, with the thin red cheat line.
    batch.add(shell(stations(NOSE_Z, CANOPY_FRONT, 0.08), 0, Math.PI * 2, undefined, 1, 32), paint);
    const glass = new Mesh(shell(inside, 0, Math.PI, undefined, 1, 24), canopy);
    glass.renderOrder = 5;
    group.add(glass);

    // Rear bulkhead under the back of the canopy, closing off the tail boom.
    const outline = Array.from({ length: 33 }, (_, i) => {
        const { x, y } = sectionPoint(CANOPY_REAR - 0.01, (i / 32) * Math.PI * 2);
        return new Vector2(x, y);
    });
    batch.add(new ShapeGeometry(new Shape(outline)), gelCoat, [0, 0, CANOPY_REAR - 0.01]);

    const line = (points: Vector3[], radius: number, material: MeshStandardMaterial) =>
        batch.add(
            tube(
                points.map((point) => point.toArray() as Triple),
                radius,
                points.length * 3
            ),
            material
        );
    // Canopy frame: a sill rail on each side and two thin arches.
    for (const angle of [0, Math.PI]) {
        const zs = stations(CANOPY_FRONT, CANOPY_REAR, 0.3);
        line(
            zs.map((z) => sectionPoint(z, angle, 0.99)),
            0.014,
            paint
        );
        line(
            zs.map((z) => sectionPoint(z, angle, 0.95).add(new Vector3(0, -0.012, 0))),
            0.008,
            materials.darkMetal
        );
    }
    for (const z of [CANOPY_FRONT, CANOPY_REAR]) {
        const arch = Array.from({ length: 13 }, (_, i) => sectionPoint(z, (i / 12) * Math.PI));
        line(arch, 0.008, paint);
    }
    // Sliding window in the left side of the canopy.
    const pane = (z: number, angle: number) => sectionPoint(z, Math.PI - angle, 0.99);
    const corners: [number, number][] = [
        [-1.74, 0.05],
        [-1.56, 0.05],
        [-1.54, 0.12],
        [-1.56, 0.2],
        [-1.72, 0.19],
        [-1.75, 0.12],
        [-1.74, 0.05],
    ];
    line(
        corners.map(([z, angle]) => pane(z, angle)),
        0.0025,
        paint
    );
    batch.add(
        box(0.008, 0.008, 0.022, 0.002),
        materials.plastic,
        pane(-1.57, 0.12).toArray() as Triple
    );
    // Canopy latches on both sills.
    for (const side of [-1, 1]) {
        const at = sectionPoint(-1.62, side > 0 ? 0 : Math.PI, 0.93);
        batch.add(box(0.014, 0.018, 0.09, 0.005), materials.red, [at.x, at.y - 0.005, at.z]);
        batch.add(box(0.016, 0.022, 0.022, 0.006), materials.white, [at.x, at.y - 0.003, -1.56]);
    }

    // Floor tray, front seat and the bulkhead towards the rear seat.
    batch.add(box(0.34, 0.015, 1.3, 0.005), materials.darkMetal, [0, -0.47, -1.7]);
    batch.add(box(0.42, 0.04, 0.42, 0.018), cloth, [0, -0.36, -1.32], [0.12, 0, 0]);
    batch.add(box(0.46, 0.62, 0.05, 0.02), cloth, [0, -0.09, -1.02], [0.34, 0, 0]);
    batch.add(box(0.2, 0.14, 0.07, 0.03), cloth, [0, 0.27, -0.9], [0.2, 0, 0]);
    batch.add(box(0.66, 0.6, 0.02), gelCoat, [0, -0.2, -0.84], [0.25, 0, 0]);
    // Thighs and shins, with the harness across the lap.
    for (const side of [-1, 1]) {
        const hip = new Vector3(side * 0.09, -0.29, -1.28);
        const knee = new Vector3(side * 0.14, -0.2, -1.66);
        const foot = new Vector3(side * 0.11, -0.4, -2.02);
        batch.add(rod(hip, knee, 0.07, 14, 0.055), trousers);
        batch.add(rod(knee, foot, 0.05, 14, 0.035), trousers);
        const joint = new CapsuleGeometry(0.052, 0.02, 4, 12);
        batch.add(joint, trousers, knee.toArray() as Triple);
        batch.add(rod(new Vector3(side * 0.2, -0.32, -1.2), hip, 0.012), strap);
        batch.add(
            rod(hip.clone().add(new Vector3(0, 0.07, 0)), new Vector3(0, -0.22, -1.32), 0.014),
            strap
        );
    }
    batch.add(cylinder(0.025, 0.025, 0.014, 16), materials.metal, [0, -0.215, -1.32]);
}
