/** Seat rows and the passengers in them, drawn as instances. */
import {
    BufferGeometry,
    Color,
    Group,
    InstancedMesh,
    Matrix4,
    SphereGeometry,
    Vector3,
    type Material,
} from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { box, type Triple } from "../../cockpit/geometry";
import { AISLE, FLOOR, ROWS, rowStation, SEAT_WIDTH } from "./layout";
import type { CabinMaterials } from "./materials";

const CLOTHES = [0x31506b, 0x7a2f35, 0x4d5b3c, 0xe4e6e6, 0x2c2f36, 0x6a5a8a, 0x56738a, 0x3f7f78];
const SKIN = [0xe3b894, 0xd6a27a, 0xb57e57, 0x8a5a3c, 0xf0cbb0];
const HAIR = [0x1c1714, 0x2b211b, 0x4a3324, 0x7b7672, 0x15120f];
const TROUSERS = [0x23303d, 0x3a3d42, 0x5a5042, 0x1f2226];

function part(geometry: BufferGeometry, at: Triple, tilt = 0): BufferGeometry {
    const moved = geometry.index ? geometry.toNonIndexed() : geometry;
    return moved.rotateX(tilt).translate(...at);
}

const merge = (parts: BufferGeometry[]) => mergeGeometries(parts);

/** Three seats abreast around x = 0, heights above the floor, facing −z. */
function seatGeometries() {
    const fabric: BufferGeometry[] = [];
    const covers: BufferGeometry[] = [];
    const hardware: BufferGeometry[] = [];
    for (const place of [-1, 0, 1]) {
        const x = place * SEAT_WIDTH;
        fabric.push(part(box(0.43, 0.12, 0.45, 0.04), [x, 0.4, 0]));
        fabric.push(part(box(0.43, 0.66, 0.1, 0.04), [x, 0.75, 0.26], 0.14));
        fabric.push(part(box(0.3, 0.16, 0.1, 0.04), [x, 1.1, 0.31], 0.14));
        covers.push(part(box(0.26, 0.15, 0.012, 0.004), [x, 1.1, 0.255], 0.14));
        hardware.push(part(box(0.38, 0.24, 0.02, 0.006), [x, 0.78, 0.325], 0.14));
        hardware.push(part(box(0.38, 0.17, 0.02, 0.006), [x, 0.5, 0.29], 0.14));
    }
    for (const edge of [-1.5, -0.5, 0.5, 1.5]) {
        hardware.push(part(box(0.045, 0.04, 0.4, 0.012), [edge * SEAT_WIDTH, 0.62, 0.03]));
        hardware.push(part(box(0.03, 0.2, 0.06), [edge * SEAT_WIDTH, 0.5, 0.17]));
    }
    for (const leg of [-0.5, 0.5]) {
        hardware.push(part(box(0.04, 0.36, 0.06), [leg, 0.17, -0.1], -0.2));
        hardware.push(part(box(0.04, 0.36, 0.06), [leg, 0.17, 0.14], 0.25));
        hardware.push(part(box(0.05, 0.02, 0.5), [leg, 0.01, 0.02]));
    }
    return { fabric: merge(fabric), covers: merge(covers), hardware: merge(hardware) };
}

/** A seated passenger, origin on the floor below the seat. */
function passengerGeometries() {
    const head = new SphereGeometry(0.098, 14, 10).scale(0.86, 1.15, 1);
    // Hair covers the crown and the back of the head and leaves the forehead free.
    const hair = new SphereGeometry(0.106, 16, 9, 0, Math.PI * 2, 0, Math.PI * 0.56)
        .scale(0.9, 1.08, 1.04)
        .rotateX(0.85);
    const clothes = [part(box(0.36, 0.52, 0.2, 0.08), [0, 0.76, 0.12], 0.14)];
    const skin = [part(head, [0, 1.19, 0.14]), part(box(0.09, 0.12, 0.09, 0.03), [0, 1.05, 0.16])];
    // Nose and ears; eyes and brows go with the hair, which is always dark enough.
    skin.push(part(box(0.022, 0.04, 0.03, 0.008), [0, 1.18, 0.04], 0.2));
    const dark = [part(hair, [0, 1.2, 0.147])];
    const trousers: BufferGeometry[] = [];
    for (const side of [-1, 1]) {
        skin.push(part(box(0.018, 0.05, 0.03, 0.007), [side * 0.086, 1.185, 0.14]));
        dark.push(part(box(0.015, 0.011, 0.01, 0.004), [side * 0.032, 1.203, 0.046]));
        dark.push(part(box(0.03, 0.005, 0.01), [side * 0.034, 1.226, 0.048]));
        clothes.push(part(box(0.09, 0.32, 0.11, 0.04), [side * 0.19, 0.82, 0.1], 0.25));
        clothes.push(part(box(0.085, 0.085, 0.28, 0.035), [side * 0.17, 0.68, -0.06], 0.1));
        skin.push(part(box(0.07, 0.05, 0.1, 0.02), [side * 0.13, 0.67, -0.22]));
        trousers.push(part(box(0.14, 0.14, 0.46, 0.05), [side * 0.09, 0.53, -0.12]));
        trousers.push(part(box(0.11, 0.46, 0.12, 0.04), [side * 0.09, 0.26, -0.31]));
        trousers.push(part(box(0.09, 0.08, 0.24, 0.03), [side * 0.09, 0.04, -0.36]));
    }
    return {
        clothes: merge(clothes),
        skin: merge(skin),
        hair: merge(dark),
        trousers: merge(trousers),
    };
}

/** Repeatable 0 … 1 per seat, so the same people sit there every time. */
function chance(seat: number, salt: number): number {
    const value = Math.sin(seat * 127.1 + salt * 311.7) * 43758.5453;
    return value - Math.floor(value);
}

export function createSeating(materials: CabinMaterials): Group {
    const group = new Group();
    const add = (geometry: BufferGeometry, material: Material, places: Matrix4[]) => {
        const mesh = new InstancedMesh(geometry, material, places.length);
        places.forEach((place, i) => mesh.setMatrixAt(i, place));
        mesh.receiveShadow = true;
        mesh.computeBoundingSphere();
        group.add(mesh);
        return mesh;
    };
    const blocks: Matrix4[] = [];
    const people: { place: Matrix4; seat: number }[] = [];
    const centre = AISLE + SEAT_WIDTH * 1.5;
    for (let row = 0; row < ROWS; row++) {
        for (const side of [-1, 1]) {
            const z = rowStation(row);
            blocks.push(new Matrix4().makeTranslation(side * centre, FLOOR, z));
            for (const place of [-1, 0, 1]) {
                const seat = row * 6 + (side + 1) * 1.5 + place + 1;
                if (chance(seat, 1) > 0.68) continue;
                const size = 0.93 + chance(seat, 2) * 0.1;
                const matrix = new Matrix4()
                    .makeRotationY((chance(seat, 3) - 0.5) * 0.24)
                    .scale(new Vector3(size, size, size));
                matrix.setPosition(side * centre + place * SEAT_WIDTH, FLOOR, z);
                people.push({ place: matrix, seat });
            }
        }
    }
    const seats = seatGeometries();
    add(seats.fabric, materials.seat, blocks).castShadow = true;
    add(seats.covers, materials.headrest, blocks);
    add(seats.hardware, materials.trim, blocks);

    const figure = passengerGeometries();
    const places = people.map(({ place }) => place);
    const colours: [BufferGeometry, number[], number][] = [
        [figure.clothes, CLOTHES, 4],
        [figure.skin, SKIN, 5],
        [figure.hair, HAIR, 6],
        [figure.trousers, TROUSERS, 7],
    ];
    const colour = new Color();
    for (const [geometry, palette, salt] of colours) {
        const mesh = add(geometry, materials.people, places);
        people.forEach(({ seat }, i) => {
            const pick = palette[Math.floor(chance(seat, salt) * palette.length)];
            mesh.setColorAt(i, colour.set(pick));
        });
    }
    return group;
}
