/** Small reusable models: parked high-wing aircraft, cars, hangars. */
import { BoxGeometry, Vector3 } from "three";
import { MeshBuilder, placement } from "./builder";

const vector = (x: number, y: number, z: number) => new Vector3(x, y, z);

/** Nose towards -Z, standing on y = 0. */
export function addAircraft(builder: MeshBuilder, accent: number): void {
    const paint = 0xd8d8d2;
    const glass = 0x1f2a33;
    const dark = 0x222222;
    builder.box(0, 0.75, -1.5, 1.0, 0.85, 1.1, paint);
    builder.box(0, 0.7, -0.1, 1.15, 1.0, 1.8, paint);
    builder.box(0, 1.7, -0.3, 1.1, 0.42, 1.4, glass);
    builder.box(0, 1.0, 1.55, 0.8, 0.7, 1.6, paint);
    builder.box(0, 1.15, 3.2, 0.45, 0.48, 1.8, paint);
    builder.box(0, 1.2, 4.55, 0.22, 0.32, 1.0, paint);
    builder.box(0, 1.15, 0.2, 1.18, 0.14, 4.0, accent);
    builder.box(0, 2.12, 0.0, 11, 0.13, 1.45, paint);
    for (const sign of [-1, 1]) {
        builder.box(sign * 5.25, 2.11, 0.0, 0.5, 0.16, 1.47, accent);
        builder.beam(vector(sign * 0.55, 0.85, 0), vector(sign * 2.5, 2.12, 0.1), 0.08, paint);
        builder.beam(vector(sign * 0.4, 0.9, 0.2), vector(sign * 1.27, 0.25, 0.3), 0.09, paint);
        builder.box(sign * 1.27, 0, 0.3, 0.17, 0.42, 0.42, dark);
    }
    builder.box(0, 1.35, 4.7, 3.4, 0.08, 0.85, paint);
    builder.add(new BoxGeometry(0.09, 1.25, 0.85), accent, placement(0, 2.05, 4.85, 0.35));
    builder.beam(vector(0, 0.8, -1.55), vector(0, 0.2, -1.65), 0.09, paint);
    builder.box(0, 0, -1.65, 0.13, 0.36, 0.36, dark);
    builder.cylinder(0, 1.15, -2.2, 0.16, 0.16, 0.14, accent);
    builder.box(0, 0.25, -2.14, 0.13, 1.9, 0.04, dark);
}

export function addCar(builder: MeshBuilder, color: number): void {
    builder.box(0, 0.32, 0, 1.75, 0.6, 4.1, color);
    builder.box(0, 0.92, 0.25, 1.6, 0.52, 2.0, 0x2a323a);
    builder.box(0, 1.44, 0.3, 1.55, 0.06, 1.7, color);
    for (const x of [-0.82, 0.82]) {
        for (const z of [-1.3, 1.3]) {
            builder.box(x, 0, z, 0.2, 0.62, 0.62, 0x161616);
        }
    }
}

/** Gable-roofed hangar, door facing -Z. An open one shows its floor and a parked aircraft. */
export function addHangar(builder: MeshBuilder, width: number, depth: number, open: boolean): void {
    const wall = 0x8d9490;
    const roof = 0x6f7678;
    const height = 5;
    const rise = 2.2;
    for (const sign of [-1, 1]) {
        builder.box((sign * width) / 2, 0, 0, 0.3, height, depth, wall);
        const slope = Math.atan2(rise, width / 2);
        builder.add(
            new BoxGeometry(width / 2 / Math.cos(slope) + 0.3, 0.2, depth + 0.6),
            roof,
            placement((sign * width) / 4, height + rise / 2, 0, 0, 0, -sign * slope)
        );
    }
    builder.box(0, 0, depth / 2, width, height, 0.3, wall);
    for (const z of [-depth / 2 + 0.2, depth / 2]) {
        for (let step = 0; step < 4; step++) {
            const span = width * (1 - (step + 0.5) / 4);
            builder.box(0, height + (step * rise) / 4, z, span, rise / 4, 0.25, wall);
        }
    }
    if (open) {
        for (const sign of [-1, 1]) {
            builder.box(sign * width * 0.44, 0, -depth / 2, width * 0.12, height, 0.2, 0x5b6a78);
        }
        builder.box(0, 0.005, 0, width - 0.4, 0.015, depth, 0x77777a);
    } else {
        for (let panel = 0; panel < 6; panel++) {
            const x = -width / 2 + (width / 6) * (panel + 0.5);
            const tone = panel % 2 ? 0x56687a : 0x607386;
            builder.box(x, 0, -depth / 2, width / 6, height, 0.2, tone);
        }
    }
    builder.box(0, height - 0.1, -depth / 2 - 0.15, width, 0.3, 0.2, 0x3f464a);
}
