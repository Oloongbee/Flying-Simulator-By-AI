/** Island top, rock revetment, pavements and painted markings of an island airport. */
import {
    BufferGeometry,
    Color,
    Float32BufferAttribute,
    Group,
    Mesh,
    MeshLambertMaterial,
    type Texture,
} from "three";
import type { Airport } from "../../core/types";
import { ISLAND } from "../layout";
import { createRandom } from "../scenery/random";
import {
    ASPHALT_STYLE,
    CONCRETE_STYLE,
    designatorTexture,
    makeCanvas,
    pavementTexture,
    rubberTexture,
    toTexture,
} from "../scenery/textures";
import * as plan from "./plan";

/** Triangles in runway coordinates (u east, v south) with heights above sea level. */
class Sheet {
    private readonly positions: number[] = [];
    private readonly uvs: number[] = [];
    private readonly colors: number[] = [];

    /** Corners [u, v, height], counter-clockwise seen from the visible side. */
    quad(corners: number[][], uvs: number[][], tint: Color | number[]): void {
        for (const index of [0, 1, 2, 0, 2, 3]) {
            const [u, v, height] = corners[index];
            this.positions.push(u, height, v);
            this.uvs.push(...uvs[index]);
            const color = tint instanceof Color ? tint : new Color().setScalar(tint[index]);
            this.colors.push(color.r, color.g, color.b);
        }
    }

    /** Flat rectangle with world-scaled uv, split into cells no larger than `cell`. */
    area(area: plan.Area, tile: number, tint: Color, lift = 0, cell = 200): void {
        const columns = Math.ceil((area.uMax - area.uMin) / cell);
        const rows = Math.ceil((area.vMax - area.vMin) / cell);
        const du = (area.uMax - area.uMin) / columns;
        const dv = (area.vMax - area.vMin) / rows;
        for (let column = 0; column < columns; column++) {
            for (let row = 0; row < rows; row++) {
                const u = area.uMin + column * du;
                const v = area.vMin + row * dv;
                const corners = [
                    [u, v],
                    [u, v + dv],
                    [u + du, v + dv],
                    [u + du, v],
                ];
                this.quad(
                    corners.map(([x, z]) => [x, z, plan.DECK + lift]),
                    corners.map(([x, z]) => [x / tile, z / tile]),
                    tint
                );
            }
        }
    }

    mesh(material: MeshLambertMaterial, order = 0): Mesh {
        const geometry = new BufferGeometry();
        geometry.setAttribute("position", new Float32BufferAttribute(this.positions, 3));
        geometry.setAttribute("uv", new Float32BufferAttribute(this.uvs, 2));
        geometry.setAttribute("color", new Float32BufferAttribute(this.colors, 3));
        geometry.computeVertexNormals();
        const mesh = new Mesh(geometry, material);
        mesh.renderOrder = order;
        mesh.receiveShadow = true;
        return mesh;
    }
}

function material(map: Texture, offset: number, transparent = false): MeshLambertMaterial {
    return new MeshLambertMaterial({
        map,
        vertexColors: true,
        transparent,
        depthWrite: !transparent,
        polygonOffset: offset > 0,
        // Small offsets: large ones bury the light points at long range.
        polygonOffsetFactor: -offset * 0.25,
        polygonOffsetUnits: -offset,
    });
}

/** Grey speckle and blobs, tinted by vertex colour: grass tufts or rip-rap boulders. */
function speckle(seed: number, blobs: number, radius: number, contrast: number): Texture {
    const size = 256;
    const random = createRandom(seed);
    const { canvas, paint } = makeCanvas(size, size);
    paint.fillStyle = "#b4b4b4";
    paint.fillRect(0, 0, size, size);
    for (let index = 0; index < blobs; index++) {
        const level = 180 + (random() - 0.5) * contrast;
        const reach = radius * (0.4 + random());
        paint.fillStyle = `rgb(${level},${level},${level})`;
        paint.beginPath();
        paint.arc(random() * size, random() * size, reach, 0, Math.PI * 2);
        paint.fill();
    }
    return toTexture(canvas);
}

function revetment(): Mesh {
    const sheet = new Sheet();
    const { uMin: west, uMax: east, vMin: north, vMax: south } = ISLAND;
    // Outline of the flat top with the outward direction at each point, corners rounded.
    const outline: number[][] = [];
    const sides = [
        { from: [west, north], to: [east, north], angle: -90 },
        { from: [east, north], to: [east, south], angle: 0 },
        { from: [east, south], to: [west, south], angle: 90 },
        { from: [west, south], to: [west, north], angle: 180 },
    ];
    for (const { from, to, angle } of sides) {
        const steps = Math.ceil(Math.hypot(to[0] - from[0], to[1] - from[1]) / 40);
        const radians = (angle * Math.PI) / 180;
        for (let step = 0; step <= steps; step++) {
            const t = step / steps;
            const u = from[0] + (to[0] - from[0]) * t;
            const v = from[1] + (to[1] - from[1]) * t;
            outline.push([u, v, Math.cos(radians), Math.sin(radians)]);
        }
        for (let step = 1; step < 6; step++) {
            const turn = radians + (step / 6) * (Math.PI / 2);
            outline.push([to[0], to[1], Math.cos(turn), Math.sin(turn)]);
        }
    }
    const random = createRandom(97);
    const rings = [0, 6, 13, plan.SHORE_WIDTH, plan.TOE_WIDTH];
    const shades = outline.map(() => rings.map(() => 0.3 + random() * 0.45));
    const point = (index: number, ring: number): number[] => {
        const [u, v, outU, outV] = outline[index];
        const reach = rings[ring];
        return [u + outU * reach, v + outV * reach, plan.DECK - reach * plan.SHORE_SLOPE];
    };
    for (let i = 0; i < outline.length; i++) {
        const next = (i + 1) % outline.length;
        for (let ring = 0; ring + 1 < rings.length; ring++) {
            const corners = [
                point(i, ring),
                point(next, ring),
                point(next, ring + 1),
                point(i, ring + 1),
            ];
            const wet = ring >= 2 ? 0.6 : 1;
            sheet.quad(
                corners,
                corners.map(([u, v, height]) => [(u + v) / 14, (u - v + height * 3) / 14]),
                [
                    shades[i][ring],
                    shades[next][ring],
                    shades[next][ring + 1],
                    shades[i][ring + 1],
                ].map((shade) => shade * wet)
            );
        }
    }
    return sheet.mesh(material(speckle(5, 500, 14, 150), 0));
}

/** Quarters of one canvas: both runway designators, tyre rubber and solid paint. */
function decalAtlas(airport: Airport): Texture {
    const { canvas, paint } = makeCanvas(1024, 1024);
    airport.ends.forEach((end, index) => {
        const digits = designatorTexture(end.designator);
        paint.drawImage(digits.image as HTMLCanvasElement, index * 512, 0);
        digits.dispose();
    });
    const rubber = rubberTexture();
    paint.drawImage(rubber.image as HTMLCanvasElement, 0, 512, 256, 512);
    rubber.dispose();
    paint.fillStyle = "#e4e4dc";
    paint.fillRect(512, 512, 512, 512);
    return toTexture(canvas, false);
}

const SOLID = [0.75, 0.25];
const WHITE = new Color(0xffffff);
const YELLOW = new Color(0xe0ac18);

function markings(): Sheet {
    const sheet = new Sheet();
    const lift = plan.DECK + 0.012;
    const box = (u: number, v: number, length: number, width: number, color = WHITE): void => {
        const [uMin, uMax] = [u - length / 2, u + length / 2];
        const [vMin, vMax] = [v - width / 2, v + width / 2];
        sheet.quad(
            [
                [uMin, vMin, lift],
                [uMin, vMax, lift],
                [uMax, vMax, lift],
                [uMax, vMin, lift],
            ],
            [SOLID, SOLID, SOLID, SOLID],
            color
        );
    };
    /** `from` is the end at the bottom of the atlas region, `half` points to its right. */
    const picture = (from: number, to: number, half: number, region: number[]): void => {
        const [left, bottom, right, top] = region;
        sheet.quad(
            [
                [from, -half, lift],
                [from, half, lift],
                [to, half, lift],
                [to, -half, lift],
            ],
            [
                [left, bottom],
                [right, bottom],
                [right, top],
                [left, top],
            ],
            WHITE
        );
    };
    const half = plan.RUNWAY.uMax;
    for (let start = -half + 90; start < half - 120; start += 50) {
        box(start + 15, 0, 30, 0.9);
    }
    for (const side of [-1, 1]) {
        for (let start = -half; start < half; start += 100) {
            box(start + 50, side * 29, 100, 0.9);
        }
    }
    for (const endIndex of [0, 1]) {
        const direction = endIndex === 0 ? 1 : -1;
        const at = (distance: number): number => direction * (distance - half);
        for (const side of [-1, 1]) {
            for (let stripe = 0; stripe < 8; stripe++) {
                box(at(21), side * (2.7 + stripe * 3.4), 30, 1.8);
            }
            box(at(430), side * 16.25, 60, 10);
            for (const [distance, bars] of [
                [150, 3],
                [300, 3],
                [600, 2],
                [750, 2],
                [900, 1],
            ]) {
                for (let bar = 0; bar < bars; bar++) {
                    box(at(distance + 11), side * (12.75 + bar * 4.5), 22.5, 3);
                }
            }
        }
        const left = endIndex * 0.5;
        picture(at(48), at(66), direction * 9, [left, 0.5, left + 0.5, 1]);
        picture(at(180), at(960), direction * 15, [0, 0, 0.25, 0.5]);
    }
    taxiMarkings(box);
    return sheet;
}

function taxiMarkings(
    box: (u: number, v: number, length: number, width: number, color?: Color) => void
): void {
    const line = (u: number, vFrom: number, vTo: number): void =>
        box(u, (vFrom + vTo) / 2, 0.3, vTo - vFrom, YELLOW);
    const first = plan.CONNECTORS[0];
    const last = plan.CONNECTORS[plan.CONNECTORS.length - 1];
    box((first + last) / 2, plan.TAXI_V, last - first, 0.3, YELLOW);
    for (const u of plan.CONNECTORS) {
        line(u, 30, plan.TAXI_V);
        // Holding position: two solid bars on the taxiway side, two dashed on the runway side.
        for (const offset of [0.5, 1.4]) {
            box(u, plan.HOLD_V + offset, plan.TAXI_HALF * 2, 0.45, YELLOW);
        }
        for (let dash = -plan.TAXI_HALF + 1; dash < plan.TAXI_HALF; dash += 3) {
            for (const offset of [-0.5, -1.4]) {
                box(u + dash, plan.HOLD_V + offset, 1.6, 0.45, YELLOW);
            }
        }
    }
    const stands = [plan.PLAYER_STAND_U, -845, -555, -1060, -380, -240];
    for (const u of stands) {
        line(u, plan.TAXI_V, plan.STAND_V + 30);
        box(u, plan.STAND_V, 6, 0.6, YELLOW);
        // Stand boundary.
        for (const side of [-1, 1]) {
            if (u === plan.PLAYER_STAND_U) box(u + side * 40, 385, 0.25, 130);
        }
    }
    line(210, plan.TAXI_V, 440);
    line(660, plan.TAXI_V, 430);
    for (let u = -915; u < -480; u += 5) {
        for (const v of [695, 715, 745, 765]) {
            box(u, v, 0.15, 5);
        }
    }
}

export function createIslandSurfaces(): Group {
    const group = new Group();
    const grass = new Sheet();
    grass.area(ISLAND, 34, new Color(0x8d9a5c));
    const asphalt = new Sheet();
    const shoulder = new Color(0xa6a298);
    asphalt.area(plan.RUNWAY_SHOULDER, 24, shoulder, 0.004);
    asphalt.area(plan.RUNWAY, 30, new Color(0xe0e0e2), 0.008, 100);
    for (const [index, area] of plan.TAXIWAYS.entries()) {
        const edge = 6;
        const wider =
            index === 0
                ? { ...area, vMin: area.vMin - edge, vMax: area.vMax + edge }
                : { ...area, uMin: area.uMin - edge, uMax: area.uMax + edge };
        asphalt.area(wider, 24, shoulder, 0.004);
        asphalt.area(area, 24, new Color(0xeceae4), 0.008);
    }
    asphalt.area(plan.ACCESS_ROAD, 24, new Color(0xc8c8c8), 0.006);
    const concrete = new Sheet();
    for (const area of plan.APRONS) {
        concrete.area(area, 30, new Color(0xf2efe8), 0.009);
    }
    concrete.area(plan.CAR_PARK, 30, new Color(0x9a9a9a), 0.006);
    group.add(
        grass.mesh(material(speckle(3, 2600, 3, 110), 0)),
        revetment(),
        asphalt.mesh(material(pavementTexture({ ...ASPHALT_STYLE, seams: 2 }, 11), 2), 1),
        concrete.mesh(material(pavementTexture({ ...CONCRETE_STYLE, seams: 3 }, 23), 3), 2)
    );
    return group;
}

/** Painted markings; the islands share the geometry and differ in the designators. */
export function createMarkings(): (airport: Airport) => Mesh {
    const { geometry } = markings().mesh(new MeshLambertMaterial());
    return (airport) => {
        const mesh = new Mesh(geometry, material(decalAtlas(airport), 4, true));
        mesh.renderOrder = 6;
        mesh.receiveShadow = true;
        return mesh;
    };
}
