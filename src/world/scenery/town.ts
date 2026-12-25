/** Houses along roads and in built-up areas, towers in the city, and street lamps. */
import {
    Color,
    Group,
    InstancedBufferAttribute,
    InstancedMesh,
    Matrix4,
    Quaternion,
    Vector3,
    type BufferGeometry,
} from "three";
import { CITY_CENTER, WORLD_EXTENT } from "../layout";
import { isAirportClear } from "./airfield";
import { createBuildingMaterial, houseGeometry, towerGeometry } from "./building-material";
import type { SceneryContext } from "./index";
import type { LightSpec } from "./lights";
import type { ObstacleGrid } from "./obstacles";
import { hash } from "./random";
import type { IsNearRoad } from "./roads";

const TILE = 2500;
const HOUSE_RANGE = 8000;
const WALLS = [0xd9d2c3, 0xc9b79c, 0xbfc3c4, 0xe4e0d6, 0xb99a84, 0xa9b0a4];
const ROOFS = [0x7d4436, 0x8c5540, 0x4d5257, 0x5e4a40, 0x6e3b34, 0x56635e];
const TOWERS = [0xc4c2bc, 0x9fabb4, 0xb8ad9c, 0x8e9498, 0xd2cec4, 0x7f919c];

interface Building {
    x: number;
    y: number;
    z: number;
    width: number;
    height: number;
    depth: number;
    yaw: number;
    wall: number;
    roof: number;
}

function collect(context: SceneryContext, isNearRoad: IsNearRoad, lamps: LightSpec[]) {
    const houses: Building[] = [];
    const towers: Building[] = [];
    const taken = new Set<string>();
    const add = (x: number, z: number, yaw: number, seed: number, tower: boolean) => {
        const spot = `${Math.round(x / 19)},${Math.round(z / 19)}`;
        if (taken.has(spot) || isAirportClear(x, z) || isNearRoad(x, z, 9)) {
            return;
        }
        const y = context.sampler.heightAt(x, z);
        const around = context.sampler.heightAt(x + 8, z + 8);
        if (y < 1.5 || Math.abs(around - y) > 3.5) {
            return;
        }
        taken.add(spot);
        const pick = (salt: number) => hash(seed, houses.length + towers.length, salt);
        if (tower) {
            const falloff = Math.exp(
                -((Math.hypot(x - CITY_CENTER.east, z - CITY_CENTER.south) / 380) ** 2)
            );
            towers.push({
                x,
                y: y - 0.5,
                z,
                width: 18 + pick(1) * 14,
                height: 13 + pick(2) * 14 + 95 * falloff * pick(3) ** 1.5,
                depth: 16 + pick(4) * 12,
                yaw,
                wall: TOWERS[Math.floor(pick(5) * TOWERS.length)],
                roof: 0x5f6265,
            });
        } else {
            const large = pick(6) > 0.92;
            houses.push({
                x,
                y: y - 0.4,
                z,
                width: (large ? 20 : 9) + pick(1) * 5,
                height: 5.5 + pick(2) * 3.5,
                depth: (large ? 11 : 7) + pick(3) * 2.5,
                yaw,
                wall: WALLS[Math.floor(pick(4) * WALLS.length)],
                roof: ROOFS[Math.floor(pick(5) * ROOFS.length)],
            });
        }
    };

    // Built-up areas: coarse search first, then a street grid.
    const coarse = 250;
    const half = WORLD_EXTENT / 2;
    for (let cx = -half; cx < half; cx += coarse) {
        for (let cz = -half; cz < half; cz += coarse) {
            const probe = [0.2, 0.8].some((a) =>
                [0.2, 0.8].some(
                    (b) => context.urbanDensityAt(cx + coarse * a, cz + coarse * b) > 0.08
                )
            );
            if (!probe) {
                continue;
            }
            const downtown = Math.hypot(cx - CITY_CENTER.east, cz - CITY_CENTER.south) < 1000;
            const step = downtown ? 42 : 31;
            for (let x = Math.ceil(cx / step) * step; x < cx + coarse; x += step) {
                for (let z = Math.ceil(cz / step) * step; z < cz + coarse; z += step) {
                    const density = context.urbanDensityAt(x, z);
                    const roll = hash(x, z, 21);
                    if (density < 0.1 || roll > density * 0.9) {
                        continue;
                    }
                    const block = hash(Math.floor(x / 220), Math.floor(z / 220), 22);
                    const yaw = block * 1.5 + (hash(x, z, 23) > 0.7 ? Math.PI / 2 : 0);
                    const range = Math.hypot(x - CITY_CENTER.east, z - CITY_CENTER.south);
                    add(
                        x + (hash(x, z, 24) - 0.5) * 8,
                        z + (hash(x, z, 25) - 0.5) * 8,
                        yaw,
                        Math.floor(x * 7 + z),
                        range < 300 + hash(x, z, 26) * 260
                    );
                }
            }
        }
    }

    context.roads.forEach((road, roadIndex) => {
        let carried = 0;
        let lamp = 0;
        for (let index = 1; index < road.length; index++) {
            const from = road[index - 1];
            const dx = road[index].east - from.east;
            const dz = road[index].south - from.south;
            const length = Math.hypot(dx, dz);
            if (length < 0.01) {
                continue;
            }
            const yaw = Math.atan2(-dz, dx);
            for (; carried < length; carried += 34) {
                const x = from.east + (dx * carried) / length;
                const z = from.south + (dz * carried) / length;
                const urban = context.urbanDensityAt(x, z);
                lamp++;
                if (urban > 0.15 && !isAirportClear(x, z)) {
                    lamps.push({
                        position: new Vector3(
                            x + (dz / length) * 6,
                            context.sampler.heightAt(x, z) + 7,
                            z - (dx / length) * 6
                        ),
                        color: 0xffb45a,
                        size: 1.6,
                        minPixels: 1.6,
                        day: 0,
                    });
                }
                for (const side of [-1, 1]) {
                    const roll = hash(lamp * side, roadIndex, 27);
                    if (roll < urban * 1.1 + 0.035) {
                        const offset = 16 + hash(lamp * side, roadIndex, 28) * 12;
                        add(
                            x - (dz / length) * offset * side,
                            z + (dx / length) * offset * side,
                            yaw,
                            lamp * side + roadIndex * 1000,
                            false
                        );
                    }
                }
            }
            carried -= length;
        }
    });
    return { houses, towers };
}

export function createTown(
    context: SceneryContext,
    isNearRoad: IsNearRoad,
    obstacles: ObstacleGrid
) {
    const lamps: LightSpec[] = [];
    const { houses, towers } = collect(context, isNearRoad, lamps);
    const group = new Group();
    const material = createBuildingMaterial();
    const streamed: { mesh: InstancedMesh; x: number; z: number }[] = [];
    const matrix = new Matrix4();
    const turn = new Quaternion();
    const up = new Vector3(0, 1, 0);
    const color = new Color();

    const instance = (list: Building[], shape: BufferGeometry, cull: boolean, size: number) => {
        const tiles = new Map<string, Building[]>();
        for (const building of list) {
            const key = `${Math.floor(building.x / size)},${Math.floor(building.z / size)}`;
            const tile = tiles.get(key);
            if (tile) {
                tile.push(building);
            } else {
                tiles.set(key, [building]);
            }
            obstacles.add(
                building.x,
                building.z,
                building.width,
                building.depth,
                building.yaw,
                building.y,
                building.y + building.height
            );
        }
        for (const [key, tile] of tiles) {
            const geometry = shape.clone();
            const roofs = new Float32Array(tile.length * 3);
            const mesh = new InstancedMesh(geometry, material, tile.length);
            tile.forEach((building, index) => {
                turn.setFromAxisAngle(up, building.yaw);
                matrix.compose(
                    new Vector3(building.x, building.y, building.z),
                    turn,
                    new Vector3(building.width, building.height, building.depth)
                );
                mesh.setMatrixAt(index, matrix);
                mesh.setColorAt(index, color.set(building.wall));
                color.set(building.roof).toArray(roofs, index * 3);
            });
            geometry.setAttribute("roofTint", new InstancedBufferAttribute(roofs, 3));
            mesh.computeBoundingSphere();
            mesh.receiveShadow = true;
            mesh.castShadow = true;
            group.add(mesh);
            if (cull) {
                const [tileX, tileZ] = key.split(",").map(Number);
                streamed.push({ mesh, x: (tileX + 0.5) * size, z: (tileZ + 0.5) * size });
            }
        }
    };
    instance(houses, houseGeometry(), true, TILE);
    instance(towers, towerGeometry(), false, TILE);

    return {
        group,
        lamps,
        update(camera: Vector3, night: number): void {
            material.emissiveIntensity = Math.min(1, night * 1.2);
            for (const tile of streamed) {
                tile.mesh.visible = Math.hypot(tile.x - camera.x, tile.z - camera.z) < HOUSE_RANGE;
            }
        },
    };
}
