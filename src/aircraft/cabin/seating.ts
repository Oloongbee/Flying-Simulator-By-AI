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
import type { Triple } from "../cockpit/geometry";
import type { CabinMaterials } from "./materials";
import { box } from "./parts";
import { chance, SEAT_WIDTH, seatPlaces, type DeckPlan } from "./plan";

const CLOTHES = [0x31506b, 0x7a2f35, 0x4d5b3c, 0xe4e6e6, 0x2c2f36, 0x6a5a8a, 0x56738a, 0x3f7f78];
const SKIN = [0xe3b894, 0xd6a27a, 0xb57e57, 0x8a5a3c, 0xf0cbb0];
const HAIR = [0x1c1714, 0x2b211b, 0x4a3324, 0x7b7672, 0x15120f];
const TROUSERS = [0x23303d, 0x3a3d42, 0x5a5042, 0x1f2226];

function part(geometry: BufferGeometry, at: Triple, tilt = 0): BufferGeometry {
    const moved = geometry.index ? geometry.toNonIndexed() : geometry;
    return moved.rotateX(tilt).translate(...at);
}

/** Rounded parts close to the walker, plain boxes further away. */
type Shaper = typeof box;
const PLAIN: Shaper = (width, height, depth) => box(width, height, depth);
/** Rows are drawn in stretches of this length in metres. */
const STRETCH = 5;
/** Beyond this distance the plain shapes do. */
const FINE_REACH = 7;

const merge = (parts: BufferGeometry[]) => mergeGeometries(parts);

/** Seats side by side around x = 0, heights above the floor, facing −z. */
function seatGeometries(abreast: number, box: Shaper) {
    const fabric: BufferGeometry[] = [];
    const covers: BufferGeometry[] = [];
    const hardware: BufferGeometry[] = [];
    const half = abreast / 2;
    for (let place = 0; place < abreast; place++) {
        const x = (place - half + 0.5) * SEAT_WIDTH;
        fabric.push(part(box(0.43, 0.12, 0.45, 0.04), [x, 0.4, 0]));
        fabric.push(part(box(0.43, 0.66, 0.1, 0.04), [x, 0.75, 0.26], 0.14));
        fabric.push(part(box(0.3, 0.16, 0.1, 0.04), [x, 1.1, 0.31], 0.14));
        covers.push(part(box(0.26, 0.15, 0.012, 0.004), [x, 1.1, 0.255], 0.14));
        hardware.push(part(box(0.38, 0.24, 0.02, 0.006), [x, 0.78, 0.325], 0.14));
        hardware.push(part(box(0.38, 0.17, 0.02, 0.006), [x, 0.5, 0.29], 0.14));
    }
    for (let edge = 0; edge <= abreast; edge++) {
        const x = (edge - half) * SEAT_WIDTH;
        hardware.push(part(box(0.045, 0.04, 0.4, 0.012), [x, 0.62, 0.03]));
        hardware.push(part(box(0.03, 0.2, 0.06), [x, 0.5, 0.17]));
    }
    const stance = (half - 0.44) * SEAT_WIDTH;
    for (const leg of [-stance, stance]) {
        hardware.push(part(box(0.04, 0.36, 0.06), [leg, 0.17, -0.1], -0.2));
        hardware.push(part(box(0.04, 0.36, 0.06), [leg, 0.17, 0.14], 0.25));
        hardware.push(part(box(0.05, 0.02, 0.5), [leg, 0.01, 0.02]));
    }
    return { fabric: merge(fabric), covers: merge(covers), hardware: merge(hardware) };
}

/** A seated passenger, origin on the floor below the seat. */
function passengerGeometries(box: Shaper) {
    const [around, down] = box === PLAIN ? [7, 5] : [14, 10];
    const head = new SphereGeometry(0.098, around, down).scale(0.86, 1.15, 1);
    // Hair covers the crown and the back of the head and leaves the forehead free.
    const hair = new SphereGeometry(0.106, around + 2, down - 1, 0, Math.PI * 2, 0, Math.PI * 0.56)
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

interface Person {
    place: Matrix4;
    seat: number;
}

/** Seat blocks by the number of seats abreast, and the people in them. */
interface Stretch {
    middle: number;
    blocks: Map<number, Matrix4[]>;
    people: Person[];
}

function divide(plan: DeckPlan): Stretch[] {
    const stretches = new Map<number, Stretch>();
    const at = (z: number) => {
        const key = Math.floor(z / STRETCH);
        const middle = (key + 0.5) * STRETCH;
        const stretch: Stretch = stretches.get(key) ?? { middle, blocks: new Map(), people: [] };
        stretches.set(key, stretch);
        return stretch;
    };
    for (const section of plan.sections) {
        for (const { x, letters } of section.columns) {
            for (let row = 0; row < section.rows; row++) {
                const z = section.first + row * section.pitch;
                const { blocks } = at(z);
                const places = blocks.get(letters.length) ?? [];
                blocks.set(letters.length, places);
                places.push(new Matrix4().makeTranslation(x, plan.floor, z));
            }
        }
        for (const { x, y, z, index, taken } of seatPlaces(plan, section)) {
            if (!taken) continue;
            const size = 0.93 + chance(index, 2) * 0.1;
            const place = new Matrix4()
                .makeRotationY((chance(index, 3) - 0.5) * 0.24)
                .scale(new Vector3(size, size, size))
                .setPosition(x, y, z);
            at(z).people.push({ place, seat: index });
        }
    }
    return [...stretches.values()];
}

function instances(geometry: BufferGeometry, material: Material, places: Matrix4[]) {
    const mesh = new InstancedMesh(geometry, material, places.length);
    places.forEach((place, i) => mesh.setMatrixAt(i, place));
    mesh.receiveShadow = true;
    mesh.computeBoundingSphere();
    return mesh;
}

/** Returns a function that draws one stretch with this level of detail. */
function painter(materials: CabinMaterials, plan: DeckPlan, box: Shaper) {
    const widths = plan.sections.flatMap(({ columns }) => columns.map((c) => c.letters.length));
    const seats = new Map(widths.map((abreast) => [abreast, seatGeometries(abreast, box)]));
    const figure = passengerGeometries(box);
    const colours: [BufferGeometry, number[], number][] = [
        [figure.clothes, CLOTHES, 4],
        [figure.skin, SKIN, 5],
        [figure.hair, HAIR, 6],
        [figure.trousers, TROUSERS, 7],
    ];
    const colour = new Color();
    return ({ blocks, people }: Stretch): Group => {
        const group = new Group();
        for (const [abreast, places] of blocks) {
            const { fabric, covers, hardware } = seats.get(abreast)!;
            const cushions = instances(fabric, materials.seat, places);
            cushions.castShadow = true;
            group.add(cushions);
            group.add(instances(covers, materials.headrest, places));
            group.add(instances(hardware, materials.trim, places));
        }
        if (people.length === 0) return group;
        const places = people.map(({ place }) => place);
        for (const [geometry, palette, salt] of colours) {
            const mesh = instances(geometry, materials.people, places);
            people.forEach(({ seat }, i) => {
                const pick = palette[Math.floor(chance(seat, salt) * palette.length)];
                mesh.setColorAt(i, colour.set(pick));
            });
            mesh.castShadow = true;
            group.add(mesh);
        }
        return group;
    };
}

export interface Seating {
    group: Group;
    /** Chooses the level of detail for a walker at this station. */
    refine(z: number): void;
}

export function createSeating(materials: CabinMaterials, plan: DeckPlan): Seating {
    const group = new Group();
    const paintFine = painter(materials, plan, box);
    const paintPlain = painter(materials, plan, PLAIN);
    const stretches = divide(plan).map((stretch) => {
        const fine = paintFine(stretch);
        const plain = paintPlain(stretch);
        group.add(fine, plain);
        return { middle: stretch.middle, fine, plain };
    });
    return {
        group,
        refine(z) {
            for (const { middle, fine, plain } of stretches) {
                fine.visible = Math.abs(middle - z) < FINE_REACH;
                plain.visible = !fine.visible;
            }
        },
    };
}
