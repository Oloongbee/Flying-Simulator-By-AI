/**
 * Trees on a jittered grid. Distant ones live in per-tile instanced meshes streamed around the
 * camera; close ones are redrawn from detailed shapes in a small set rebuilt as the camera moves.
 */
import {
    Color,
    Group,
    InstancedMesh,
    Matrix4,
    MeshLambertMaterial,
    Quaternion,
    Sphere,
    Vector3,
    type BufferGeometry,
} from "three";
import { isOnShoreRoad } from "../harbor/plan";
import { isAirportClear } from "./airfield";
import type { SceneryContext } from "./index";
import { hash } from "./random";
import type { IsNearRoad } from "./roads";
import { detailedTrees, distantTrees, type TreeKind } from "./tree-models";

const SPACING = 13;
const TILE_CELLS = 72;
const TILE = SPACING * TILE_CELLS;
const DRAW_RANGE = 3800;
const NEAR_RANGE = 600;
const NEAR_MARGIN = 45;
const NEAR_CAPACITY = 3000;
const ROWS_PER_SLICE = 6;

interface Tree {
    x: number;
    y: number;
    z: number;
    height: number;
    radius: number;
    kind: TreeKind;
    tint: number;
    yaw: number;
}

const PALETTE = [
    [0x2a4430, 0x34503a, 0x25402f, 0x3b5433],
    [0x4a6631, 0x5a7236, 0x3f5c2c, 0x6b7438],
    [0x52703a, 0x446234, 0x767a3a, 0x58683a],
];

function createTreeSource(context: SceneryContext, isNearRoad: IsNearRoad) {
    const hedge = (along: number, across: number) => {
        const field = 230;
        const line = Math.round(across / field);
        return (
            Math.abs(across - line * field) < SPACING * 0.55 &&
            hash(Math.floor(along / field), line, 41) < 0.17
        );
    };
    return function treeAt(column: number, row: number): Tree | null {
        const x = (column + 0.15 + hash(column, row, 1) * 0.7) * SPACING;
        const z = (row + 0.15 + hash(column, row, 2) * 0.7) * SPACING;
        const forest = context.forestDensityAt(x, z);
        const chance = hash(column, row, 3);
        let wanted = chance < forest * 0.93;
        if (!wanted && forest < 0.15) {
            // Bent field boundaries, so the hedgerows never read as a grid.
            const tilted = x * 0.94 + z * 0.34 + Math.sin(z / 190) * 38 + Math.sin(x / 71) * 9;
            const crossed = z * 0.94 - x * 0.34 + Math.sin(x / 230) * 46 + Math.sin(z / 83) * 11;
            wanted =
                chance < 0.003 ||
                (chance < 0.8 && (hedge(tilted, crossed) || hedge(crossed, tilted)));
        }
        if (!wanted || isAirportClear(x, z) || isNearRoad(x, z, 11) || isOnShoreRoad(x, z)) {
            return null;
        }
        if (context.urbanDensityAt(x, z) > 0.2 && hash(column, row, 4) > 0.06) {
            return null;
        }
        const y = context.sampler.heightAt(x, z);
        if (y < 1.2 || y > 1100) {
            return null;
        }
        const pick = hash(column, row, 5);
        // Species cluster in patches, conifers take over with altitude.
        const patch = hash(Math.floor(x / 170), Math.floor(z / 170), 6);
        const conifer = y > 300 ? 0.85 : patch < 0.35 ? 0.75 : 0.12;
        const kind: TreeKind = pick < conifer ? 0 : hash(column, row, 8) < 0.6 ? 1 : 2;
        const size = 0.7 + hash(column, row, 9) * 0.6;
        const height = [14, 11, 13][kind] * size;
        return {
            x,
            y: y - 0.2,
            z,
            height,
            radius: [3.7, 5.4, 4.5][kind] * size * (0.85 + forest * 0.3),
            kind,
            tint: PALETTE[kind][Math.floor(hash(column, row, 10) * 4)],
            yaw: hash(column, row, 11) * Math.PI * 2,
        };
    };
}

/** Lambert material whose instances shrink to nothing outside [from, to] metres. */
function rangedMaterial(from: number, to: number, fade: number): MeshLambertMaterial {
    const material = new MeshLambertMaterial({ vertexColors: true });
    material.onBeforeCompile = (shader) => {
        shader.uniforms.rangeFrom = { value: from };
        shader.uniforms.rangeTo = { value: to };
        shader.uniforms.rangeFade = { value: fade };
        shader.vertexShader = shader.vertexShader
            .replace(
                "#include <common>",
                "#include <common>\nuniform float rangeFrom, rangeTo, rangeFade;"
            )
            .replace(
                "#include <begin_vertex>",
                `#include <begin_vertex>
                vec3 treeOrigin = (modelMatrix * vec4(instanceMatrix[3].xyz, 1.0)).xyz;
                float treeRange = distance(treeOrigin.xz, cameraPosition.xz);
                transformed *= step(rangeFrom, treeRange)
                    * (1.0 - smoothstep(rangeTo - rangeFade, rangeTo, treeRange));`
            );
    };
    material.customProgramCacheKey = () => "ranged-tree";
    return material;
}

const matrix = new Matrix4();
const turn = new Quaternion();
const up = new Vector3(0, 1, 0);
const origin = new Vector3();
const scale = new Vector3();
const color = new Color();

function place(mesh: InstancedMesh, index: number, tree: Tree): void {
    turn.setFromAxisAngle(up, tree.yaw);
    origin.set(tree.x, tree.y, tree.z);
    scale.set(tree.radius, tree.height, tree.radius);
    mesh.setMatrixAt(index, matrix.compose(origin, turn, scale));
    mesh.setColorAt(index, color.set(tree.tint));
}

export function createTrees(context: SceneryContext, isNearRoad: IsNearRoad) {
    const treeAt = createTreeSource(context, isNearRoad);
    const cache = new Map<number, Tree | null>();
    const cached = (column: number, row: number): Tree | null => {
        const key = (column + 8192) * 16384 + row + 8192;
        let tree = cache.get(key);
        if (tree === undefined) {
            if (cache.size > 60000) {
                cache.clear();
            }
            tree = treeAt(column, row);
            cache.set(key, tree);
        }
        return tree;
    };

    const group = new Group();
    const farMaterial = rangedMaterial(NEAR_RANGE, DRAW_RANGE, 500);
    const nearMaterial = rangedMaterial(0, NEAR_RANGE, 0.001);
    const farShapes = distantTrees();
    const nearMeshes = detailedTrees().map((geometry) => {
        const mesh = new InstancedMesh(geometry, nearMaterial, NEAR_CAPACITY);
        mesh.count = 0;
        mesh.frustumCulled = false;
        mesh.castShadow = true;
        mesh.receiveShadow = true;
        group.add(mesh);
        return mesh;
    });
    nearMeshes.forEach((mesh) => mesh.setColorAt(0, color));

    const tiles = new Map<string, InstancedMesh[]>();

    function* buildTile(tileX: number, tileZ: number): Generator<void, void> {
        const lists: Tree[][] = [[], []];
        for (let row = 0; row < TILE_CELLS; row++) {
            for (let column = 0; column < TILE_CELLS; column++) {
                const tree = treeAt(tileX * TILE_CELLS + column, tileZ * TILE_CELLS + row);
                if (tree) {
                    lists[tree.kind === 0 ? 0 : 1].push(tree);
                }
            }
            if (row % ROWS_PER_SLICE === ROWS_PER_SLICE - 1) {
                yield;
            }
        }
        const meshes = lists.flatMap((list, shape) => {
            if (list.length === 0) {
                return [];
            }
            const mesh = new InstancedMesh(
                farShapes[shape] as BufferGeometry,
                farMaterial,
                list.length
            );
            list.forEach((tree, index) => place(mesh, index, tree));
            const middle = new Vector3((tileX + 0.5) * TILE, 0, (tileZ + 0.5) * TILE);
            let low = Infinity;
            let high = -Infinity;
            for (const tree of list) {
                low = Math.min(low, tree.y);
                high = Math.max(high, tree.y + tree.height);
            }
            middle.y = (low + high) / 2;
            mesh.boundingSphere = new Sphere(middle, Math.hypot(TILE * 0.72, (high - low) / 2));
            group.add(mesh);
            return [mesh];
        });
        tiles.set(`${tileX},${tileZ}`, meshes);
    }

    let building: Generator<void, void> | null = null;
    const lastScan = new Vector3(Infinity, 0, 0);
    const lastNear = new Vector3(Infinity, 0, 0);
    let queue: [number, number][] = [];

    const tileRange = (tileX: number, tileZ: number, position: Vector3) => {
        const dx = Math.max(tileX * TILE - position.x, 0, position.x - (tileX + 1) * TILE);
        const dz = Math.max(tileZ * TILE - position.z, 0, position.z - (tileZ + 1) * TILE);
        return Math.hypot(dx, dz);
    };

    function scan(camera: Vector3): void {
        const reach = Math.ceil(DRAW_RANGE / TILE);
        const centerX = Math.floor(camera.x / TILE);
        const centerZ = Math.floor(camera.z / TILE);
        queue = [];
        for (let tileX = centerX - reach; tileX <= centerX + reach; tileX++) {
            for (let tileZ = centerZ - reach; tileZ <= centerZ + reach; tileZ++) {
                if (
                    tileRange(tileX, tileZ, camera) < DRAW_RANGE &&
                    !tiles.has(`${tileX},${tileZ}`)
                ) {
                    queue.push([tileX, tileZ]);
                }
            }
        }
        queue.sort((a, b) => tileRange(...a, camera) - tileRange(...b, camera));
        for (const [key, meshes] of tiles) {
            const [tileX, tileZ] = key.split(",").map(Number);
            if (tileRange(tileX, tileZ, camera) > DRAW_RANGE + 400) {
                for (const mesh of meshes) {
                    group.remove(mesh);
                    mesh.dispose();
                }
                tiles.delete(key);
            }
        }
        building = null;
    }

    /** Works on queued tiles for at most `budget` milliseconds. */
    function stream(budget: number): void {
        const started = performance.now();
        while (performance.now() - started < budget) {
            if (!building) {
                const next = queue.shift();
                if (!next) {
                    return;
                }
                if (tiles.has(`${next[0]},${next[1]}`)) {
                    continue;
                }
                building = buildTile(...next);
            }
            if (building.next().done) {
                building = null;
            }
        }
    }

    function rebuildNear(camera: Vector3): void {
        const range = NEAR_RANGE + NEAR_MARGIN;
        const counts = [0, 0, 0];
        const lastColumn = Math.floor((camera.x + range) / SPACING);
        const lastRow = Math.floor((camera.z + range) / SPACING);
        for (
            let column = Math.floor((camera.x - range) / SPACING);
            column <= lastColumn;
            column++
        ) {
            for (let row = Math.floor((camera.z - range) / SPACING); row <= lastRow; row++) {
                const tree = cached(column, row);
                if (!tree || Math.hypot(tree.x - camera.x, tree.z - camera.z) > range) {
                    continue;
                }
                if (counts[tree.kind] < NEAR_CAPACITY) {
                    place(nearMeshes[tree.kind], counts[tree.kind]++, tree);
                }
            }
        }
        nearMeshes.forEach((mesh, kind) => {
            mesh.count = counts[kind];
            mesh.instanceMatrix.needsUpdate = true;
            mesh.instanceColor!.needsUpdate = true;
        });
    }

    return {
        group,
        update(camera: Vector3): void {
            const jump = Math.hypot(camera.x - lastScan.x, camera.z - lastScan.z);
            if (jump > 200) {
                lastScan.copy(camera);
                scan(camera);
                // First frame or a teleport: fill everything now instead of over many frames.
                if (jump > 1500) {
                    stream(Infinity);
                }
            }
            if (Math.hypot(camera.x - lastNear.x, camera.z - lastNear.z) > NEAR_MARGIN) {
                lastNear.copy(camera);
                rebuildNear(camera);
            }
            stream(2);
        },
        obstacleAt(east: number, height: number, south: number): boolean {
            const centerColumn = Math.floor(east / SPACING);
            const centerRow = Math.floor(south / SPACING);
            for (let column = centerColumn - 1; column <= centerColumn + 1; column++) {
                for (let row = centerRow - 1; row <= centerRow + 1; row++) {
                    const tree = cached(column, row);
                    if (!tree || height < tree.y || height > tree.y + tree.height * 0.95) {
                        continue;
                    }
                    const reach = tree.radius * 0.75;
                    if ((east - tree.x) ** 2 + (south - tree.z) ** 2 < reach * reach) {
                        return true;
                    }
                }
            }
            return false;
        },
    };
}
