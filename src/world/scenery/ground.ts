/** Runways, taxiways, aprons and their painted markings, all within 2 cm of the terrain. */
import {
    BufferGeometry,
    Color,
    Float32BufferAttribute,
    Group,
    Mesh,
    MeshLambertMaterial,
    type Texture,
} from "three";
import { AIRFIELDS, toWorld, type Airfield, type Rect } from "./airfield";
import { hash } from "./random";
import {
    ASPHALT_STYLE,
    CONCRETE_STYLE,
    designatorTexture,
    paintTexture,
    pavementTexture,
    rubberTexture,
} from "./textures";

interface Layer {
    material: MeshLambertMaterial;
    order: number;
    /** Metres covered by one texture repeat; 0 means the quad carries its own 0 … 1 uv. */
    tile: number;
    positions: number[];
    uvs: number[];
    colors: number[];
}

function makeLayer(
    order: number,
    tile: number,
    map: Texture,
    color = 0xffffff,
    transparent = false
): Layer {
    const material = new MeshLambertMaterial({
        map,
        color,
        vertexColors: true,
        transparent,
        depthWrite: !transparent,
        polygonOffset: true,
        polygonOffsetFactor: -order,
        polygonOffsetUnits: -order * 8,
    });
    return { material, order, tile, positions: [], uvs: [], colors: [] };
}

/** Corners in (u, v), ordered so that the face points up, with matching uv. */
function addQuad(layer: Layer, field: Airfield, corners: number[][], uvs?: number[][]): void {
    const world = corners.map(([u, v]) => toWorld(field, u, v));
    const height = field.airport.elevation + 0.004 + layer.order * 0.002;
    for (const index of [0, 1, 2, 0, 2, 3]) {
        const point = world[index];
        layer.positions.push(point.east, height, point.south);
        const [u, v] = corners[index];
        if (uvs) {
            layer.uvs.push(...uvs[index]);
        } else {
            layer.uvs.push(u / layer.tile, v / layer.tile);
        }
        // Large scale patchiness so that tiling does not show.
        const shade = 0.93 + 0.14 * hash(Math.round(u / 40), Math.round(v / 9), 3);
        layer.colors.push(shade, shade, shade);
    }
}

/** Axis-aligned rectangle in airfield coordinates, subdivided along its long side. */
function addRect(layer: Layer, field: Airfield, area: Rect, step = 0): void {
    const count = step > 0 ? Math.max(1, Math.ceil((area.uMax - area.uMin) / step)) : 1;
    const width = (area.uMax - area.uMin) / count;
    for (let index = 0; index < count; index++) {
        const from = area.uMin + index * width;
        const to = from + width;
        addQuad(layer, field, [
            [from, area.vMin],
            [from, area.vMax],
            [to, area.vMax],
            [to, area.vMin],
        ]);
    }
}

function box(u: number, v: number, length: number, width: number): Rect {
    return { uMin: u - length / 2, uMax: u + length / 2, vMin: v - width / 2, vMax: v + width / 2 };
}

interface Layers {
    shoulder: Layer;
    apron: Layer;
    taxiway: Layer;
    runway: Layer;
    rubber: Layer;
    white: Layer;
    yellow: Layer;
}

function markRunway(layers: Layers, field: Airfield, group: Group): void {
    const { runwayLength, runwayWidth, ends } = field.airport;
    const half = runwayLength / 2;
    const white = layers.white;
    for (let start = -half + 75; start < half - 100; start += 50) {
        addRect(white, field, box(start + 15, 0, 30, 0.5));
    }
    for (const v of [-1, 1]) {
        addRect(white, field, box(0, v * (runwayWidth / 2 - 0.7), runwayLength, 0.6), 100);
    }
    ends.forEach((end, endIndex) => {
        // `direction` points from the threshold into the runway, `lateral` to the pilot's right.
        const direction = endIndex === 0 ? 1 : -1;
        const threshold = -direction * half;
        const at = (distance: number) => threshold + direction * distance;
        const stripes = runwayWidth >= 30 ? 4 : 3;
        const pitch = (runwayWidth / 2 - 2) / stripes;
        for (let stripe = 0; stripe < stripes; stripe++) {
            for (const sign of [-1, 1]) {
                const v = sign * (1.2 + pitch * (stripe + 0.5));
                addRect(white, field, box(at(21), v, 30, pitch * 0.55));
            }
        }
        const size = runwayWidth >= 30 ? 13 : 10;
        const near = at(45);
        const far = at(45 + size);
        const right = (direction * size) / 2;
        const digits = makeLayer(6, 0, designatorTexture(end.designator), 0xffffff, true);
        addQuad(
            digits,
            field,
            [
                [near, -right],
                [near, right],
                [far, right],
                [far, -right],
            ],
            [
                [0, 0],
                [1, 0],
                [1, 1],
                [0, 1],
            ]
        );
        group.add(buildMesh(digits));
        const scale = runwayWidth / 30;
        for (const sign of [-1, 1]) {
            addRect(white, field, box(at(300), sign * 7 * scale, 45, 5 * scale));
            for (const [distance, bars] of [
                [150, 3],
                [450, 2],
                [600, 1],
            ]) {
                if (distance > half - 40) {
                    continue;
                }
                for (let bar = 0; bar < bars; bar++) {
                    const v = sign * (5 + bar * 2.6) * scale;
                    addRect(white, field, box(at(distance), v, 22, 1.5 * scale));
                }
            }
        }
        const rubberLength = Math.min(420, half);
        const width = runwayWidth * 0.55;
        const from = at(300 - rubberLength * 0.45);
        const to = at(300 + rubberLength * 0.55);
        addQuad(
            layers.rubber,
            field,
            [
                [from, (-direction * width) / 2],
                [from, (direction * width) / 2],
                [to, (direction * width) / 2],
                [to, (-direction * width) / 2],
            ],
            [
                [0, 0],
                [1, 0],
                [1, 1],
                [0, 1],
            ]
        );
    });
}

function markTaxiways(layers: Layers, field: Airfield): void {
    const { side, taxiOffset, taxiWidth, connectors, stubU, airport } = field;
    const yellow = layers.yellow;
    const vertical = (u: number, vFrom: number, vTo: number) => {
        const first = vFrom * side;
        const second = vTo * side;
        addRect(yellow, field, {
            uMin: u - 0.12,
            uMax: u + 0.12,
            vMin: Math.min(first, second),
            vMax: Math.max(first, second),
        });
    };
    const first = Math.min(...connectors);
    const last = Math.max(...connectors);
    addRect(yellow, field, box((first + last) / 2, taxiOffset * side, last - first, 0.24), 100);
    const halfRunway = airport.runwayWidth / 2;
    const hold = airport.runwayLength > 1200 ? 68 : 36;
    for (const u of connectors) {
        vertical(u, halfRunway + 1, taxiOffset);
        // Holding position: two solid bars on the taxiway side, two dashed on the runway side.
        for (const offset of [0.9, 1.5]) {
            addRect(yellow, field, box(u, (hold + offset) * side, taxiWidth, 0.25));
        }
        for (let dash = -taxiWidth / 2 + 0.5; dash < taxiWidth / 2; dash += 1.8) {
            for (const offset of [-0.3, 0.3]) {
                addRect(yellow, field, box(u + dash, (hold + offset) * side, 0.9, 0.25));
            }
        }
    }
    const parking = 100 + (airport.runwayLength > 1200 ? 90 : 0);
    vertical(stubU, taxiOffset, airport.runwayLength > 1200 ? parking : 99);
    const stopAt = (airport.runwayLength > 1200 ? 192 : 101) * side;
    addRect(yellow, field, box(stubU, stopAt, 3, 0.3));
}

function buildMesh(layer: Layer): Mesh {
    const geometry = new BufferGeometry();
    geometry.setAttribute("position", new Float32BufferAttribute(layer.positions, 3));
    geometry.setAttribute("uv", new Float32BufferAttribute(layer.uvs, 2));
    geometry.setAttribute("color", new Float32BufferAttribute(layer.colors, 3));
    const normals = new Float32Array(layer.positions.length);
    for (let index = 1; index < normals.length; index += 3) {
        normals[index] = 1;
    }
    geometry.setAttribute("normal", new Float32BufferAttribute(normals, 3));
    const mesh = new Mesh(geometry, layer.material);
    mesh.renderOrder = layer.order;
    mesh.receiveShadow = true;
    return mesh;
}

export function createGround(): Group {
    const group = new Group();
    const asphalt = pavementTexture(ASPHALT_STYLE, 11);
    const concrete = pavementTexture(CONCRETE_STYLE, 23);
    const paint = paintTexture();
    const layers: Layers = {
        shoulder: makeLayer(1, 24, asphalt, new Color(0xbcb8a8).getHex()),
        apron: makeLayer(2, 20, concrete),
        taxiway: makeLayer(3, 24, asphalt, 0xe4e2de),
        runway: makeLayer(4, 30, asphalt, 0xe0e0e2),
        rubber: makeLayer(5, 0, rubberTexture(), 0xffffff, true),
        white: makeLayer(6, 6, paint),
        yellow: makeLayer(6, 6, paint, 0xd2a21c),
    };
    for (const field of AIRFIELDS) {
        const { runwayLength, runwayWidth } = field.airport;
        addRect(layers.shoulder, field, box(0, 0, runwayLength + 24, runwayWidth + 5), 100);
        addRect(layers.runway, field, box(0, 0, runwayLength, runwayWidth), 50);
        for (const area of field.taxiways) {
            addRect(layers.taxiway, field, area, 100);
        }
        addRect(layers.apron, field, field.apron, 40);
        markRunway(layers, field, group);
        markTaxiways(layers, field);
    }
    for (const layer of Object.values(layers) as Layer[]) {
        group.add(buildMesh(layer));
    }
    return group;
}

/** Darkens the pavement (not its markings) in rain. */
export function createWetness(ground: Group): (rain: number) => void {
    const pavement = ground.children
        .filter((child): child is Mesh => child instanceof Mesh && child.renderOrder <= 4)
        .map((mesh) => mesh.material as MeshLambertMaterial)
        .map((material) => ({ material, dry: material.color.clone() }));
    return (rain) => {
        const wetness = Math.min(1, rain * 2);
        for (const { material, dry } of pavement) {
            material.color.copy(dry).multiplyScalar(1 - 0.4 * wetness);
        }
    };
}
