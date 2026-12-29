/** Assembles terrain, sky, sea, clouds, lights and scenery into the World contract. */
import { yieldToPage } from "../core/yield";
import { CLEAR_SKY } from "../core/sky";
import { DirectionalLight, HemisphereLight, PCFShadowMap, Scene, Vector3 } from "three";
import type { LightingState, SkyConditions, TimeOfDay, World, WorldFactory } from "../core/types";
import { createAtmosphereFog, installAtmosphereFog, setAtmosphereFog } from "./atmosphere-fog";
import { createClouds } from "./clouds";
import { AIRPORTS, WORLD_EXTENT } from "./layout";
import { createMapCanvas } from "./map-canvas";
import { createRain } from "./rain";
import { createScenery } from "./scenery/index";
import { createSkyDome } from "./sky-dome";
import { TIMES_OF_DAY } from "./sky-presets";
import { createTerrainDataAsync } from "./terrain-data";
import { createTerrainMaterial } from "./terrain-material";
import { createClipmap } from "./terrain-mesh";
import {
    createHeightTexture,
    createLandTexture,
    createNoiseTexture,
    createNormalTexture,
} from "./terrain-textures";
import { createSea } from "./water";
import { applyWeatherLighting, coverAt, encodeFog } from "./weather";

const SHADOW_HALF_SIZE = 45;
const SHADOW_MAP_SIZE = 2048;
const SHADOW_DISTANCE = 300;

interface SunShadow {
    follow(focus: Vector3, direction: Vector3): void;
    setExtent(halfSize: number): void;
}

function createSunShadow(sun: DirectionalLight): SunShadow {
    sun.castShadow = true;
    sun.shadow.mapSize.set(SHADOW_MAP_SIZE, SHADOW_MAP_SIZE);
    const camera = sun.shadow.camera;
    let distance = SHADOW_DISTANCE;
    let texel = 0;
    // The map keeps its size; only the box, depth range and biases follow the aircraft class.
    const setExtent = (halfSize: number): void => {
        const scale = Math.max(1, halfSize / SHADOW_HALF_SIZE);
        distance = SHADOW_DISTANCE * scale;
        texel = (halfSize * 2) / SHADOW_MAP_SIZE;
        camera.left = camera.bottom = -halfSize;
        camera.right = camera.top = halfSize;
        camera.near = 1;
        camera.far = distance * 2;
        camera.updateProjectionMatrix();
        // A constant offset in metres, expressed in depth units.
        sun.shadow.bias = (-0.12 * scale) / (distance * 2);
        sun.shadow.normalBias = 0.03 * scale;
    };
    setExtent(SHADOW_HALF_SIZE);
    const right = new Vector3();
    const up = new Vector3();
    const centre = new Vector3();
    const snap = (value: number): number => Math.round(value / texel) * texel;
    const follow = (focus: Vector3, direction: Vector3): void => {
        // Move in whole shadow texels so edges do not crawl.
        right.set(0, 1, 0).cross(direction).normalize();
        up.crossVectors(direction, right);
        centre
            .copy(direction)
            .multiplyScalar(focus.dot(direction))
            .addScaledVector(right, snap(focus.dot(right)))
            .addScaledVector(up, snap(focus.dot(up)));
        sun.target.position.copy(centre);
        sun.position.copy(centre).addScaledVector(direction, distance);
        sun.target.updateMatrixWorld();
    };
    return { follow, setExtent };
}

export const createWorld: WorldFactory = async (renderer, onProgress) => {
    installAtmosphereFog();
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = PCFShadowMap;
    const pause = async (fraction: number, label: string): Promise<void> => {
        onProgress(fraction, label);
        await yieldToPage();
    };

    await pause(0, "正在生成海岛地形");
    const terrain = await createTerrainDataAsync((fraction) =>
        onProgress(fraction * 0.55, "正在生成海岛地形")
    );
    await pause(0.57, "正在绘制地表");
    const heightMap = createHeightTexture(terrain);
    const reliefMap = createNormalTexture(terrain);
    const noiseMap = createNoiseTexture();
    await pause(0.66, "正在铺设道路与林地");
    const landMap = createLandTexture(terrain);
    const clipmap = createClipmap(
        createTerrainMaterial({ heightMap, reliefMap, landMap, noiseMap })
    );

    await pause(0.74, "正在布置天空与云");
    const scene = new Scene();
    const fog = createAtmosphereFog();
    scene.fog = fog;
    const sky = createSkyDome(noiseMap);
    const sea = createSea(noiseMap, heightMap);
    const clouds = createClouds();
    const rain = createRain();
    const sun = new DirectionalLight();
    const ambient = new HemisphereLight();
    const shadow = createSunShadow(sun);
    scene.add(sky.mesh, clipmap.group, sea.mesh, clouds.mesh, rain.mesh, sun, sun.target, ambient);

    await pause(0.82, "正在建造机场与城镇");
    const scenery = createScenery({
        sampler: terrain,
        forestDensityAt: terrain.forestDensityAt,
        urbanDensityAt: terrain.urbanDensityAt,
        roads: terrain.roads,
    });
    scene.add(scenery.group);

    await pause(0.94, "正在绘制航图");
    const mapCanvas = createMapCanvas(terrain);

    const lighting: LightingState = {
        sunDirection: new Vector3(),
        sunColor: 0,
        sunIntensity: 0,
        skyColor: 0,
        groundColor: 0,
        ambientIntensity: 0,
        exposure: 1,
        nightFactor: 0,
    };

    let time: TimeOfDay = "noon";
    const weather: SkyConditions = { ...CLEAR_SKY };
    let viewHeight = 0;
    let litCover = 0;

    const relight = (): void => {
        litCover = coverAt(weather, viewHeight);
        applyWeatherLighting(lighting, time, weather, viewHeight);
        sun.color.setHex(lighting.sunColor);
        sun.intensity = lighting.sunIntensity;
        ambient.color.setHex(lighting.skyColor);
        ambient.groundColor.setHex(lighting.groundColor);
        ambient.intensity = lighting.ambientIntensity;
    };
    const setTimeOfDay = (timeOfDay: TimeOfDay): void => {
        time = timeOfDay;
        const index = TIMES_OF_DAY.indexOf(timeOfDay);
        relight();
        setAtmosphereFog(fog, timeOfDay, weather);
        sky.setPreset(index);
        sea.setPreset(index);
        clouds.setTimeOfDay(timeOfDay);
    };
    const setSky = (conditions: SkyConditions): void => {
        Object.assign(weather, conditions);
        relight();
        setAtmosphereFog(fog, time, weather);
        sky.setWeather(encodeFog(0, weather).far, weather.ceiling);
        clouds.mesh.visible = weather.ceiling === null;
        rain.setSky(weather);
        scenery.setSky(weather);
    };
    setTimeOfDay("noon");
    setSky(CLEAR_SKY);

    const world: World = {
        scene,
        sampler: {
            heightAt: terrain.heightAt,
            surfaceAt: (east, south) =>
                scenery.surfaceAt(east, south) ?? terrain.surfaceAt(east, south),
            obstacleAt: (east, up, south) => scenery.obstacleAt(east, up, south),
        },
        airports: AIRPORTS,
        lighting,
        setTimeOfDay,
        setSky,
        update(update) {
            viewHeight = update.cameraPosition.y;
            if (Math.abs(coverAt(weather, viewHeight) - litCover) > 0.01) relight();
            rain.update(update, lighting.nightFactor);
            clipmap.update(update.cameraPosition);
            sky.update(update.time);
            sea.update(update.cameraPosition, update.time);
            clouds.update(update.cameraPosition, update.delta, update.groundWind);
            shadow.follow(update.aircraftPosition, lighting.sunDirection);
            scenery.update(update, lighting);
        },
        cloudDensityAt: (position) => (clouds.mesh.visible ? clouds.densityAt(position) : 0),
        setShadowExtent: shadow.setExtent,
        mapCanvas,
        mapExtent: WORLD_EXTENT,
    };
    onProgress(1, "完成");
    return world;
};
