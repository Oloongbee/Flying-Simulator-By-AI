/** Buildings and clutter of the airfields, merged into two draw calls per airport. */
import { CylinderGeometry, Group, Matrix4, Mesh, MeshLambertMaterial, Vector3 } from "three";
import {
    fieldYaw,
    HOME_FIELD,
    NORTH_FIELD,
    toWorld,
    VALLEY_FIELD,
    type Airfield,
} from "./airfield";
import { MeshBuilder, placement } from "./builder";
import type { LightSpec } from "./lights";
import { addAircraft, addCar, addHangar } from "./models";
import type { ObstacleGrid } from "./obstacles";
import { createRandom } from "./random";

/**
 * Places things in airfield coordinates: u along the runway, `depth` away from it towards the
 * built-up side. A turn of 0 makes a model's -Z (its front) face the runway.
 */
class Site {
    readonly solid = new MeshBuilder();
    readonly glass = new MeshBuilder();
    private readonly yaw: number;

    constructor(
        readonly field: Airfield,
        private readonly obstacles: ObstacleGrid
    ) {
        this.yaw = fieldYaw(field) + (field.side < 0 ? Math.PI : 0);
    }

    at(u: number, depth: number, turn = 0): void {
        const point = toWorld(this.field, u, depth * this.field.side);
        const matrix: Matrix4 = placement(
            point.east,
            this.field.airport.elevation,
            point.south,
            0,
            this.yaw + turn
        );
        this.solid.frame.copy(matrix);
        this.glass.frame.copy(matrix);
    }

    block(u: number, depth: number, width: number, length: number, height: number, turn = 0): void {
        const point = toWorld(this.field, u, depth * this.field.side);
        const bottom = this.field.airport.elevation;
        this.obstacles.add(
            point.east,
            point.south,
            width,
            length,
            this.yaw + turn,
            bottom,
            bottom + height
        );
    }
}

function fence(site: Site, depth: number, uFrom: number, uTo: number): void {
    site.at(0, depth);
    const flip = site.field.side;
    for (let u = uFrom; u <= uTo; u += 4) {
        site.solid.box(u * flip, 0, 0, 0.08, 1.8, 0.08, 0x8a8d8c);
    }
    for (const height of [0.5, 1.1, 1.7]) {
        const middle = ((uFrom + uTo) / 2) * flip;
        site.solid.box(middle, height, 0, uTo - uFrom, 0.04, 0.03, 0x9a9d9c);
    }
}

function parkedAircraft(site: Site, u: number, depth: number, turn: number, accent: number): void {
    site.at(u, depth, turn);
    addAircraft(site.solid, accent);
    site.block(u, depth, 11, 2, 2.4, turn);
    site.block(u, depth, 1.3, 7.5, 2.4, turn);
}

function hangar(site: Site, u: number, depth: number, open: boolean): void {
    const width = 18;
    const length = 15;
    site.at(u, depth);
    addHangar(site.solid, width, length, open);
    const flip = site.field.side;
    if (open) {
        for (const sign of [-1, 1]) {
            site.block(u + sign * flip * 9, depth, 0.5, length, 7);
        }
        site.block(u, depth + length / 2, width, 0.5, 7);
        site.at(u, depth + 1);
        addAircraft(site.solid, 0x2f5f4a);
    } else {
        site.block(u, depth, width, length, 7.2);
    }
}

function controlTower(site: Site, u: number, depth: number, lights: LightSpec[]): void {
    site.at(u, depth);
    const { solid, glass } = site;
    solid.box(0, 0, 0, 6, 13, 6, 0xbab5a8);
    solid.box(0, 13, 0, 8.4, 0.5, 8.4, 0x70726f);
    glass.cylinder(0, 13.5, 0, 3.3, 4.1, 2.8, 0x2c4450, 8);
    solid.cylinder(0, 16.3, 0, 4.4, 4.4, 0.35, 0x54585a, 8);
    solid.cylinder(0, 16.65, 0, 1.2, 0.4, 0.8, 0xb03a2a);
    solid.box(1.8, 16.6, 1.0, 0.08, 4, 0.08, 0xcccccc);
    for (let floor = 0; floor < 4; floor++) {
        glass.box(0, 2 + floor * 3, -3.02, 1.2, 1.2, 0.06, 0x2a3844);
    }
    site.block(u, depth, 8.4, 8.4, 17.5);
    const point = toWorld(site.field, u, depth * site.field.side);
    const position = new Vector3(point.east, site.field.airport.elevation + 17.8, point.south);
    const beacon = { position, size: 1.4, minPixels: 3, day: 0, blink: 2.4 };
    lights.push({ ...beacon, color: 0xfff2c0 });
    lights.push({
        ...beacon,
        position: position.clone().setY(position.y + 2.9),
        color: 0xff2010,
        blink: 0,
        minPixels: 2,
        size: 0.5,
        day: 0.15,
    });
}

function terminal(site: Site, u: number, depth: number, width: number): void {
    site.at(u, depth);
    const { solid, glass } = site;
    solid.box(0, 0, 0, width, 5.2, 13, 0xc4bfb2);
    solid.box(0, 5.2, 0, width + 1.6, 0.45, 15, 0x5d6468);
    solid.box(width / 4, 5.65, 2, 4, 1.1, 3, 0x8b8f90);
    for (let x = -width / 2 + 2.4; x < width / 2 - 1; x += 3.6) {
        for (const z of [-6.52, 6.52]) {
            glass.box(x, 1.2, z, 2.6, 2.6, 0.06, 0x2b4654);
        }
    }
    solid.box(0, 3.9, -7.4, width * 0.5, 0.18, 2.6, 0x8a3f33);
    site.block(u, depth, width + 1, 14, 6.5);
}

function fuelStation(site: Site, u: number, depth: number): void {
    site.at(u, depth);
    const { solid } = site;
    for (const x of [-4, 4]) {
        solid.box(x, 0, 0, 0.3, 3.6, 0.3, 0x9a9c9e);
    }
    solid.box(0, 3.6, 0, 10, 0.4, 5, 0xb04434);
    solid.box(0, 0, 0, 2, 0.25, 0.9, 0x8e8c86);
    solid.box(0, 0.25, 0, 0.7, 1.4, 0.5, 0xd4d2cc);
    solid.add(
        new CylinderGeometry(1.2, 1.2, 4.5, 12),
        0xd2d4d2,
        placement(8, 1.6, 0, 0, 0, Math.PI / 2)
    );
    for (const x of [6.5, 9.5]) {
        solid.box(x, 0, 0, 0.3, 0.5, 1.8, 0x55575a);
    }
    site.block(u, depth, 10, 5, 4);
    site.block(u + 8 * site.field.side, depth, 4.5, 2.4, 2.8);
}

/** Guidance board: yellow or red face on two short legs. */
function sign(site: Site, u: number, depth: number, color: number): void {
    site.at(u, depth);
    for (const x of [-0.7, 0.7]) {
        site.solid.box(x, 0, 0, 0.08, 0.35, 0.08, 0x444444);
    }
    site.solid.box(0, 0.35, 0, 1.9, 0.8, 0.2, 0x26282a);
    site.glass.box(0, 0.45, -0.12, 1.6, 0.6, 0.05, color);
    site.glass.box(0, 0.45, 0.12, 1.6, 0.6, 0.05, color);
}

function buildHome(site: Site, lights: LightSpec[]): void {
    const random = createRandom(101);
    terminal(site, -38, 266, 34);
    controlTower(site, 22, 268, lights);
    hangar(site, -150, 262, false);
    hangar(site, -122, 262, true);
    hangar(site, -94, 262, false);
    hangar(site, 62, 266, false);
    fuelStation(site, 58, 214);
    [
        [-150, 205, 0.1, 0x9c2f25],
        [-128, 204, -0.06, 0x23527c],
        [-106, 206, 0.03, 0xb58018],
        [-18, 208, 0, 0x2f5f4a],
        [8, 207, 0.05, 0x23527c],
    ].forEach(([u, depth, turn, accent]) => parkedAircraft(site, u, depth, turn, accent));
    const colors = [0xa33b30, 0x2f4f74, 0xc9c9c4, 0x2b2d30, 0x7d8285, 0x5e6f4e];
    for (let index = 0; index < 26; index++) {
        if (random() < 0.3) {
            continue;
        }
        const u = -70 + (index % 13) * 3.2;
        const depth = index < 13 ? 290 : 299;
        site.at(u, depth);
        addCar(site.solid, colors[Math.floor(random() * colors.length)]);
        site.block(u, depth, 1.8, 4.2, 1.5);
    }
    site.at(-50, 294.5);
    site.solid.box(0, 0, 0, 48, 0.012, 16, 0x55565a);
    // Fuel truck beside the hangars.
    site.at(88, 236, Math.PI / 2);
    site.solid.box(0, 0.6, -2.2, 2.3, 1.7, 1.8, 0xb9a13a);
    site.solid.box(0, 0.7, 1.0, 2.2, 1.5, 4.2, 0xc8cac8);
    site.solid.box(0, 0.35, 0, 1.9, 0.4, 6.4, 0x2a2a2a);
    site.block(88, 236, 2.4, 6.6, 2.5, Math.PI / 2);
    fence(site, 250, -235, -162);
    fence(site, 250, 76, 160);
    fence(site, 310, -235, 160);
    sign(site, -28, 134, 0xc99a14);
    sign(site, -92, 134, 0x18191a);
    for (const u of site.field.connectors) {
        sign(site, u + (u > 0 ? -28 : 28), 130, 0xa82a1e);
    }
}

function buildValley(site: Site, lights: LightSpec[]): void {
    hangar(site, 118, 150, false);
    hangar(site, 92, 150, true);
    terminal(site, 50, 150, 18);
    parkedAircraft(site, 120, 102, 0.1, 0x9c2f25);
    parkedAircraft(site, 134, 104, -0.1, 0x23527c);
    fuelStation(site, 160, 118);
    site.at(14, 140);
    site.solid.box(0, 0, 0, 4, 6.5, 4, 0xbab5a8);
    site.glass.box(0, 6.5, 0, 4.6, 2, 4.6, 0x2c4450);
    site.solid.box(0, 8.5, 0, 5.2, 0.35, 5.2, 0x8a3f33);
    site.block(14, 140, 5.2, 5.2, 9);
    const point = toWorld(site.field, 14, 140 * site.field.side);
    lights.push({
        position: new Vector3(point.east, site.field.airport.elevation + 9.3, point.south),
        color: 0xfff2c0,
        size: 1,
        minPixels: 2.5,
        day: 0,
        blink: 2.4,
    });
    fence(site, 172, -10, 180);
    sign(site, 45, 134, 0xc99a14);
    for (const u of site.field.connectors) {
        sign(site, u + (u > 0 ? -28 : 28), 84, 0xa82a1e);
    }
}

function buildNorth(site: Site, lights: LightSpec[]): void {
    terminal(site, -90, 326, 60);
    controlTower(site, 0, 322, lights);
    for (const u of [50, 76, 102]) hangar(site, u, 330, u === 76);
    fuelStation(site, -205, 318);
    parkedAircraft(site, 60, 272, 0.05, 0x9c2f25);
    parkedAircraft(site, 88, 272, -0.05, 0x23527c);
    fence(site, 350, -240, 130);
    sign(site, -55, 168, 0xc99a14);
    for (const u of site.field.connectors) {
        sign(site, u + (u > 0 ? -34 : 34), 165, 0xa82a1e);
    }
}

export function createAirportObjects(obstacles: ObstacleGrid) {
    const group = new Group();
    const lights: LightSpec[] = [];
    const solidMaterial = new MeshLambertMaterial({ vertexColors: true, flatShading: true });
    const glassMaterial = new MeshLambertMaterial({ vertexColors: true, flatShading: true });
    // Windows and sign faces glow with their own colour, warmed, after dark.
    const glow = { value: 0 };
    glassMaterial.onBeforeCompile = (shader) => {
        shader.uniforms.glow = glow;
        shader.fragmentShader = shader.fragmentShader
            .replace("#include <common>", "#include <common>\nuniform float glow;")
            .replace(
                "#include <emissivemap_fragment>",
                "#include <emissivemap_fragment>\n" +
                    "totalEmissiveRadiance += (vColor.rgb * 0.8 + vec3(0.16, 0.11, 0.05)) * glow;"
            );
    };
    const sites: [Airfield, (site: Site, lights: LightSpec[]) => void][] = [
        [HOME_FIELD, buildHome],
        [VALLEY_FIELD, buildValley],
        [NORTH_FIELD, buildNorth],
    ];
    for (const [field, build] of sites) {
        const site = new Site(field, obstacles);
        build(site, lights);
        for (const [builder, material] of [
            [site.solid, solidMaterial],
            [site.glass, glassMaterial],
        ] as const) {
            const mesh = new Mesh(builder.build(), material);
            mesh.castShadow = true;
            mesh.receiveShadow = true;
            group.add(mesh);
        }
    }
    return {
        group,
        lights,
        setNight(night: number): void {
            glow.value = night * 0.9;
        },
    };
}
