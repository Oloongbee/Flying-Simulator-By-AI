/** Man-made scenery and vegetation. */
import { Group, Mesh, MeshLambertMaterial } from "three";
import type { LightingState, SkyConditions, SurfaceKind, WorldUpdate } from "../../core/types";
import { lightBoost } from "../weather";
import { createIslands } from "../harbor/index";
import { createAirportObjects } from "./airport-objects";
import { HOME_FIELD, NORTH_FIELD, surfaceAt, toWorld, VALLEY_FIELD } from "./airfield";
import { MeshBuilder } from "./builder";
import { createGround, createWetness } from "./ground";
import { createLandmarks } from "./landmarks";
import { createAirportLights, createLightPoints, updateLightPoints } from "./lights";
import { ObstacleGrid } from "./obstacles";
import { createRoadIndex } from "./roads";
import { createTown } from "./town";
import { createTrees } from "./trees";
import { createWindsock } from "./windsock";
import { Vector3 } from "three";

export interface SceneryContext {
    sampler: { heightAt(east: number, south: number): number };
    forestDensityAt(east: number, south: number): number;
    urbanDensityAt(east: number, south: number): number;
    roads: ReadonlyArray<ReadonlyArray<{ east: number; south: number }>>;
}

export interface Scenery {
    group: Group;
    obstacleAt(east: number, up: number, south: number): boolean;
    surfaceAt(east: number, south: number): SurfaceKind | null;
    update(update: WorldUpdate, lighting: LightingState): void;
    setSky(sky: SkyConditions): void;
}

export function createScenery(context: SceneryContext): Scenery {
    const group = new Group();
    group.name = "scenery";
    const obstacles = new ObstacleGrid();
    const isNearRoad = createRoadIndex(context.roads);
    const objects = createAirportObjects(obstacles);
    const landmarks = createLandmarks(context, obstacles);
    const town = createTown(context, isNearRoad, obstacles);
    const trees = createTrees(context, isNearRoad);
    const islands = createIslands(obstacles);
    const lights = createAirportLights(
        [...objects.lights, ...landmarks.lights, ...islands.lights],
        islands.papi
    );
    const lamps = createLightPoints(town.lamps, true);

    const windsocks = [
        { field: HOME_FIELD, u: -420, v: -88 },
        { field: VALLEY_FIELD, u: -260, v: 84 },
        { field: NORTH_FIELD, u: -520, v: -95 },
    ].map(({ field, u, v }) => {
        const point = toWorld(field, u, v);
        obstacles.add(
            point.east,
            point.south,
            0.6,
            0.6,
            0,
            field.airport.elevation,
            field.airport.elevation + 6.5
        );
        return createWindsock(new Vector3(point.east, field.airport.elevation, point.south));
    });

    // Housings under the PAPI lamps.
    const housings = new MeshBuilder();
    for (const { position, facing } of lights.papiBases) {
        const ground = position.y - 0.8;
        const x = position.x - facing.x * 0.45;
        const z = position.z - facing.z * 0.45;
        housings.box(x, ground + 0.35, z, 0.8, 0.5, 0.8, 0xb5632a, Math.atan2(facing.x, facing.z));
        housings.box(x, ground, z, 0.12, 0.35, 0.12, 0x55585a);
    }
    const housingMesh = new Mesh(housings.build(), new MeshLambertMaterial({ vertexColors: true }));

    const ground = createGround();
    const setWetness = createWetness(ground);
    group.add(ground, objects.group, landmarks.group, town.group, trees.group);
    group.add(
        islands.group,
        housingMesh,
        lights.group,
        lamps,
        ...windsocks.map((sock) => sock.group)
    );

    return {
        group,
        surfaceAt,
        obstacleAt: (east, up, south) =>
            obstacles.contains(east, up, south) || trees.obstacleAt(east, up, south),
        setSky(sky) {
            lights.setBoost(lightBoost(sky));
            setWetness(sky.rain);
        },
        update(update, lighting) {
            const { cameraPosition, groundWind, time, delta } = update;
            lights.update(cameraPosition, lighting, time);
            updateLightPoints(lamps, lighting.nightFactor, time);
            lamps.visible = lighting.nightFactor > 0.05;
            objects.setNight(lighting.nightFactor);
            islands.update(cameraPosition, lighting.nightFactor);
            town.update(cameraPosition, lighting.nightFactor);
            trees.update(cameraPosition);
            for (const sock of windsocks) {
                sock.update(groundWind, time, delta);
            }
        },
    };
}
