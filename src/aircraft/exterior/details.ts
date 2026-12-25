// Small static fittings and the simple cabin seen through the windows from outside.
import {
    BoxGeometry,
    CapsuleGeometry,
    Group,
    SphereGeometry,
    TorusGeometry,
    Vector3,
    type BufferGeometry,
} from "three";
import { fairedBar, mergedMesh, rod } from "./geometry.ts";
import type { Materials } from "./materials.ts";

export function buildDetails(materials: Materials): Group {
    const dark: BufferGeometry[] = [];
    const metal: BufferGeometry[] = [];
    const white: BufferGeometry[] = [];

    // Cooling air intakes on the cowl face, either side of the spinner, and the lower air filter.
    for (const side of [-1, 1]) {
        dark.push(
            new SphereGeometry(1, 16, 8)
                .scale(0.082, 0.062, 0.02)
                .translate(side * 0.2, -0.095, -2.068)
        );
        white.push(
            new TorusGeometry(1, 0.13, 6, 24)
                .scale(0.09, 0.07, 0.07)
                .translate(side * 0.2, -0.095, -2.076)
        );
    }
    dark.push(new BoxGeometry(0.2, 0.07, 0.03).translate(0, -0.33, -2.065));
    // Cowl flap-less exit and exhaust pipe under the right side.
    metal.push(rod(new Vector3(0.22, -0.55, -1.3), new Vector3(0.23, -0.68, -1.12), 0.032, 10));
    dark.push(rod(new Vector3(0.23, -0.681, -1.119), new Vector3(0.231, -0.69, -1.107), 0.026, 10));

    // Door handles and fuel/oil access.
    for (const side of [-1, 1]) {
        metal.push(new BoxGeometry(0.012, 0.028, 0.11).translate(side * 0.573, 0.02, 0.4));
    }
    // Antennas: two VHF blades on the cabin roof aft, VOR whiskers on the fin, belly transponder.
    white.push(fairedBar(new Vector3(0, 0.38, 2.05), new Vector3(0, 0.66, 2.2), 0.09, 0.016));
    white.push(fairedBar(new Vector3(0, 0.3, 2.65), new Vector3(0, 0.5, 2.75), 0.07, 0.014));
    for (const side of [-1, 1]) {
        metal.push(rod(new Vector3(0, 1.17, 5.3), new Vector3(side * 0.32, 1.19, 5.62), 0.007, 5));
    }
    dark.push(rod(new Vector3(0, -0.6, 1.5), new Vector3(0, -0.7, 1.52), 0.008, 5));
    // Tail tie-down skid.
    metal.push(rod(new Vector3(0, -0.14, 4.3), new Vector3(0, -0.28, 4.45), 0.012, 6));
    // Pitot tube under the left wing.
    metal.push(rod(new Vector3(-2.9, 0.66, 0.05), new Vector3(-2.9, 0.54, 0.05), 0.012, 6));
    metal.push(rod(new Vector3(-2.9, 0.54, 0.07), new Vector3(-2.9, 0.54, -0.14), 0.009, 6));

    const group = new Group();
    group.add(
        mergedMesh(dark, materials.dark),
        mergedMesh(metal, materials.metal),
        mergedMesh(white, materials.skin)
    );
    return group;
}

export function buildCabin(materials: Materials): Group {
    const seats: BufferGeometry[] = [];
    const dark: BufferGeometry[] = [];
    for (const [x, z] of [
        [-0.27, -0.05],
        [0.27, -0.05],
        [-0.24, 0.85],
        [0.24, 0.85],
    ]) {
        seats.push(new BoxGeometry(0.4, 0.14, 0.42).translate(x, -0.3, z));
        seats.push(new BoxGeometry(0.38, 0.62, 0.11).rotateX(0.16).translate(x, 0.02, z + 0.27));
    }
    dark.push(new BoxGeometry(0.92, 0.36, 0.06).translate(0, -0.09, -0.8));
    dark.push(new BoxGeometry(0.86, 0.03, 0.2).translate(0, 0.095, -0.86));
    // Pilot figure.
    const shirt: BufferGeometry[] = [
        new CapsuleGeometry(0.14, 0.28, 4, 10).translate(-0.27, -0.04, 0.02),
        rod(new Vector3(-0.42, 0.06, 0), new Vector3(-0.36, -0.1, -0.45), 0.045),
        rod(new Vector3(-0.13, 0.06, 0), new Vector3(-0.19, -0.1, -0.45), 0.045),
    ];
    const skin = [new SphereGeometry(0.1, 14, 10).translate(-0.27, 0.3, -0.03)];
    dark.push(new TorusGeometry(0.105, 0.018, 6, 16, Math.PI).translate(-0.27, 0.31, -0.03));

    const group = new Group();
    group.add(
        mergedMesh(seats, materials.upholstery),
        mergedMesh(dark, materials.dark),
        mergedMesh(shirt, materials.navy),
        mergedMesh(skin, materials.bulkhead)
    );
    return group;
}
