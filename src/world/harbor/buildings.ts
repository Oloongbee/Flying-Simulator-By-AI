/** Terminal, tower, hangars, sheds, tanks, stands, causeway and piles of the harbor airport. */
import { BufferGeometry, Float32BufferAttribute, Matrix4, PlaneGeometry } from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { MeshBuilder, placement } from "../scenery/builder";
import type { ObstacleGrid } from "../scenery/obstacles";
import { createRandom } from "../scenery/random";
import { makeCanvas, toTexture } from "../scenery/textures";
import { buildLandside } from "./landside";
import { addAirliner, addVehicle, type VehicleKind } from "./models";
import * as plan from "./plan";

const TERMINAL = { uMin: -910, uMax: -490, vFront: 580, vBack: 650 };
export const PIERS = [-790, -610];
export const TOWER = { u: -300, v: 650, height: 70 };
export const MASTS = [
    [-1150, 572],
    [-990, 572],
    [-742, 574],
    [-658, 574],
    [-430, 572],
    [-170, 572],
    [210, 486],
    [660, 476],
];
export const MAST_HEIGHT = 28;
export const PARKED = [
    { u: -845, v: 520, heading: 180, scale: 1, accent: 0x1f5fa8 },
    { u: -555, v: 520, heading: 0, scale: 1, accent: 0xb3342c },
    { u: -1060, v: 508, heading: 180, scale: 1.3, accent: 0x1c7a68 },
    { u: -380, v: 505, heading: 180, scale: 1, accent: 0x6a3d8c },
    { u: -240, v: 505, heading: 180, scale: 1, accent: 0xd07a18 },
];

export class Site {
    readonly solid = new MeshBuilder();
    readonly glass = new MeshBuilder();

    constructor(private readonly obstacles: ObstacleGrid) {}

    /** Box standing at runway coordinates, `base` metres above the apron; optionally solid. */
    box(
        u: number,
        v: number,
        base: number,
        width: number,
        height: number,
        depth: number,
        color: number,
        blocks = false
    ): void {
        this.solid.box(
            plan.CENTRE_EAST + u,
            plan.DECK + base,
            plan.CENTRE_SOUTH + v,
            width,
            height,
            depth,
            color
        );
        if (blocks) this.block(u, v, width, depth, base, base + height);
    }

    window(
        u: number,
        v: number,
        base: number,
        width: number,
        height: number,
        depth: number,
        color: number
    ): void {
        const east = plan.CENTRE_EAST + u;
        const south = plan.CENTRE_SOUTH + v;
        this.glass.box(east, plan.DECK + base, south, width, height, depth, color);
    }

    cylinder(
        u: number,
        v: number,
        base: number,
        bottom: number,
        top: number,
        height: number,
        color: number,
        sides = 10
    ): void {
        const east = plan.CENTRE_EAST + u;
        const south = plan.CENTRE_SOUTH + v;
        this.solid.cylinder(east, plan.DECK + base, south, bottom, top, height, color, sides);
    }

    block(u: number, v: number, width: number, depth: number, low: number, high: number): void {
        this.obstacles.add(
            plan.CENTRE_EAST + u,
            plan.CENTRE_SOUTH + v,
            width,
            depth,
            0,
            plan.DECK + low,
            plan.DECK + high
        );
    }

    /** Runs `draw` with the builder's frame at (u, v), turned to a compass heading. */
    placed(u: number, v: number, heading: number, scale: number, draw: () => void): void {
        const frame = placement(
            plan.CENTRE_EAST + u,
            plan.DECK,
            plan.CENTRE_SOUTH + v,
            0,
            (-heading * Math.PI) / 180
        );
        this.solid.frame.copy(frame.multiply(new Matrix4().makeScale(scale, scale, scale)));
        draw();
        this.solid.frame.identity();
    }
}

/** Curved roof: an arc across the depth, gently waved along the length, seen from both sides. */
function curvedRoof(
    site: Site,
    uMin: number,
    uMax: number,
    vMin: number,
    vMax: number,
    eaves: number,
    rise: number,
    color: number
): void {
    const along = Math.ceil((uMax - uMin) / 12);
    const across = 8;
    const point = (i: number, j: number): number[] => {
        const u = uMin + ((uMax - uMin) * i) / along;
        const t = j / across;
        const wave = 1 + 0.25 * Math.sin((u - uMin) / 26);
        const height = eaves + rise * Math.sin(Math.PI * t) * wave;
        return [
            plan.CENTRE_EAST + u,
            plan.DECK + height,
            plan.CENTRE_SOUTH + vMin + (vMax - vMin) * t,
        ];
    };
    const positions: number[] = [];
    for (let i = 0; i < along; i++) {
        for (let j = 0; j < across; j++) {
            const quad = [point(i, j), point(i, j + 1), point(i + 1, j + 1), point(i + 1, j)];
            for (const index of [0, 1, 2, 0, 2, 3, 0, 2, 1, 0, 3, 2]) {
                positions.push(...quad[index]);
            }
        }
    }
    const geometry = new BufferGeometry();
    geometry.setAttribute("position", new Float32BufferAttribute(positions, 3));
    geometry.computeVertexNormals();
    site.solid.add(geometry, color, new Matrix4());
}

function terminal(site: Site): void {
    const { uMin, uMax, vFront, vBack } = TERMINAL;
    const length = uMax - uMin;
    const centre = (uMin + uMax) / 2;
    const depth = vBack - vFront;
    const random = createRandom(401);
    site.box(centre, vFront + depth / 2 + 2, 0, length, 15, depth - 4, 0xcfd2d4);
    site.block(centre, vFront + depth / 2, length, depth, 0, 24);
    for (let u = uMin + 5; u < uMax; u += 10) {
        for (const [v, height] of [
            [vFront + 3.8, 14],
            [vBack + 0.2, 9],
        ]) {
            const tone = [0x2f5670, 0x376680, 0x29495f, 0x40708a][Math.floor(random() * 4)];
            site.window(u, v, 1, 9.4, height - 1, 0.4, tone);
        }
        site.box(u - 5, vFront + 2.5, 0, 0.6, 15, 3, 0xeef0f0);
    }
    site.box(centre, vFront + 3.5, 6.8, length, 0.5, 0.6, 0xeef0f0);
    curvedRoof(site, uMin - 8, uMax + 8, vFront - 6, vBack + 6, 15, 8, 0xdfe3e6);
    for (const u of [uMin, uMax]) {
        site.box(u, vFront + depth / 2, 15, 1, 4, depth - 12, 0xcfd2d4);
    }
    // Posts behind the sign.
    for (let u = -750; u <= -650; u += 20) {
        site.box(u, vFront - 5.6, 12, 0.6, 6, 0.6, 0x555a5e);
    }
}

function jetBridge(site: Site, uFrom: number, uTo: number, v: number): void {
    const middle = (uFrom + uTo) / 2;
    const length = Math.abs(uTo - uFrom);
    site.box(middle, v, 3.2, length, 2.8, 3, 0xc3c7ca);
    site.window(middle, v, 4.2, length - 2, 1, 3.1, 0x31505f);
    site.box(uTo, v, 3, 4, 3.4, 4.2, 0x8c9296);
    site.box(uTo + Math.sign(uFrom - uTo) * 4, v, 0, 1, 3.2, 1, 0x555a5e, true);
    site.block(middle, v, length + 4, 4.2, 3, 6.4);
}

function piers(site: Site): void {
    for (const u of PIERS) {
        const start = 440;
        const length = TERMINAL.vFront - start + 4;
        const centre = start + length / 2;
        site.box(u, centre, 0, 16, 4, length, 0xc4c7c9);
        site.window(u, centre, 4, 15.4, 3.6, length - 0.8, 0x335a72);
        for (let v = start + 8; v < TERMINAL.vFront; v += 10) {
            site.box(u, v, 4, 16, 3.6, 0.6, 0xe6e8e8);
        }
        curvedRoof(site, u - 9, u + 9, start - 2, TERMINAL.vFront, 7.6, 2.2, 0xdfe3e6);
        site.block(u, centre, 16, length, 0, 10);
    }
    jetBridge(site, PIERS[0] - 8, -842.5, 532);
    jetBridge(site, PIERS[1] + 8, -557.5, 509);
    // Retracted bridge of the player's stand.
    jetBridge(site, PIERS[0] + 8, -757, 466);
}

function stands(site: Site): void {
    for (const { u, v, heading, scale, accent } of PARKED) {
        site.placed(u, v, heading, scale, () => addAirliner(site.solid, accent));
        const forward = heading === 0 ? -1 : 1;
        site.block(u, v, 4.2 * scale, 38 * scale, 0, 6 * scale);
        site.block(u, v + forward * -1 * scale, 35 * scale, 7 * scale, 2 * scale, 3 * scale);
        site.block(u, v - forward * 17 * scale, 13 * scale, 5 * scale, 4 * scale, 12 * scale);
    }
    const vehicles: [VehicleKind, number, number, number][] = [
        ["fuel", -828, 500, 0],
        ["carts", -872, 545, 90],
        ["tug", -555, 494, 0],
        ["carts", -532, 545, 0],
        ["fuel", -575, 462, 90],
        ["tug", -648, 558, 270],
        ["carts", -752, 558, 90],
        ["bus", -350, 548, 90],
        ["bus", -270, 556, 90],
        ["fuel", -1025, 545, 45],
    ];
    for (const [kind, u, v, heading] of vehicles) {
        site.placed(u, v, heading, 1, () => addVehicle(site.solid, kind));
        const sideways = heading % 180 !== 0;
        site.block(u, v, sideways ? 10 : 3, sideways ? 3 : 10, 0, 3.4);
    }
    for (const [u, v] of MASTS) {
        site.cylinder(u, v, 0, 0.45, 0.25, MAST_HEIGHT, 0x8d9296, 6);
        site.box(u, v, MAST_HEIGHT - 0.4, 3, 0.8, 0.8, 0x3c4042);
        site.block(u, v, 1, 1, 0, MAST_HEIGHT);
    }
}

function tower(site: Site): void {
    const { u, v } = TOWER;
    site.box(u, v, 0, 24, 8, 18, 0xc9ccce);
    site.cylinder(u, v, 8, 5, 3.6, 49, 0xd8dbdc, 12);
    site.cylinder(u, v, 57, 4.4, 7.4, 2, 0x8d9296, 12);
    site.glass.cylinder(
        plan.CENTRE_EAST + u,
        plan.DECK + 59,
        plan.CENTRE_SOUTH + v,
        6.6,
        7.8,
        5,
        0x2c4c60,
        12
    );
    site.cylinder(u, v, 64, 8.4, 7, 1.4, 0x555a5e, 12);
    site.cylinder(u, v, 65.4, 2.4, 1.6, 1.6, 0xb03a2a, 8);
    site.box(u, v, 67, 0.2, TOWER.height - 67, 0.2, 0xcccccc);
    site.block(u, v, 16, 16, 0, TOWER.height);
    site.block(u, v, 24, 18, 0, 8);
}

function hangar(site: Site, u: number, accent: number): void {
    const [width, depth, front] = [90, 55, 492];
    const v = front + depth / 2;
    site.box(u, v, 0, width, 18, depth, 0xb9bec2);
    site.block(u, v, width, depth, 0, 27);
    curvedRoof(site, u - width / 2, u + width / 2, front, front + depth, 18, 7, 0x8a949c);
    for (let panel = -3; panel <= 3; panel++) {
        const color = panel % 2 === 0 ? 0x6f7981 : 0x7d878f;
        site.box(u + panel * 10, front - 0.3, 0, 9.6, 15, 0.4, color);
    }
    site.box(u, front - 0.4, 15.4, width - 8, 2, 0.4, accent);
}

function cargo(site: Site): void {
    for (const u of [515, 660, 805]) {
        site.box(u, 510, 0, 100, 11, 40, 0xc2b9a6, true);
        site.box(u, 510, 11, 102, 1.2, 42, 0x7a6f62);
        for (let door = -40; door <= 40; door += 16) {
            site.box(u + door, 489.8, 0, 8, 6, 0.4, 0x4a5a68);
        }
        for (let pallet = -30; pallet <= 30; pallet += 12) {
            site.box(
                u + pallet,
                468,
                0,
                3,
                2.2,
                2.4,
                pallet % 24 === 6 ? 0x9aa4ac : 0x8a7652,
                true
            );
        }
    }
}

function fuelFarm(site: Site): void {
    for (const u of [1080, 1120]) {
        for (const v of [560, 610]) {
            site.cylinder(u, v, 0, 14, 14, 14, 0xdfe2e3, 16);
            site.cylinder(u, v, 14, 14, 2, 2.4, 0xb9bec2, 16);
            site.block(u, v, 28, 28, 0, 16.4);
        }
    }
    for (const v of [538, 632]) site.box(1100, v, 0, 90, 1.4, 1, 0x9a948a, true);
    for (const u of [1055, 1145]) site.box(u, 585, 0, 1, 1.4, 94, 0x9a948a, true);
}

export function buildHarborSite(obstacles: ObstacleGrid): Site {
    const site = new Site(obstacles);
    terminal(site);
    piers(site);
    stands(site);
    tower(site);
    hangar(site, 120, 0x1f5fa8);
    hangar(site, 300, 0xb3342c);
    cargo(site);
    fuelFarm(site);
    buildLandside(site, obstacles);
    return site;
}

/** The name on the terminal, readable from the apron and from the landside. */
export function signGeometry(): {
    geometry: BufferGeometry;
    texture: ReturnType<typeof toTexture>;
} {
    const { canvas, paint } = makeCanvas(1024, 128);
    paint.fillStyle = "#12355c";
    paint.fillRect(0, 0, 1024, 128);
    paint.fillStyle = "#ffffff";
    paint.font = "700 100px sans-serif";
    paint.textAlign = "center";
    paint.textBaseline = "middle";
    paint.fillText("沧 海 国 际 机 场", 512, 68);
    const east = plan.CENTRE_EAST - 700;
    const faces = [
        [TERMINAL.vFront - 6, Math.PI],
        [TERMINAL.vBack + 7, 0],
    ].map(([v, turn]) =>
        new PlaneGeometry(112, 14).applyMatrix4(
            placement(east, plan.DECK + 24, plan.CENTRE_SOUTH + v, 0, turn)
        )
    );
    return { geometry: mergeGeometries(faces), texture: toTexture(canvas, false) };
}
