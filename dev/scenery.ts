/**
 * Test page. Query: view=<preset> or x,y,z (camera) + heading,pitch; fov, night=1, wind=<knots>.
 */
import {
    BufferAttribute,
    Color,
    DirectionalLight,
    Fog,
    HemisphereLight,
    Mesh,
    MeshLambertMaterial,
    PerspectiveCamera,
    PlaneGeometry,
    Quaternion,
    Scene,
    Vector3,
    WebGLRenderer,
} from "three";
import type { LightingState } from "../src/core/types";
import { createScenery } from "../src/world/scenery";
import { createTerrainData } from "../src/world/terrain-data";

/** x, y, z, heading, pitch */
const VIEWS: Record<string, number[]> = {
    t09: [-830, 15, 0, 90, -4],
    t27: [830, 15, 0, 270, -4],
    final1: [-2350, 110, 0, 90, -4],
    final3: [-6050, 304, 0, 90, -3.5],
    apron: [-20, 30, 110, 195, -9],
    top: [0, 1900, 100, 0, -89],
    sock: [-420, 19, -66, 0, -3],
    city: [-5600, 220, 3700, 310, -12],
    forest: [1500, 0, -3500, 30, -6],
    valley: [8650, 300, -12100, 160, -5],
};

const query = new URLSearchParams(location.search);
const number = (name: string, fallback: number) => Number(query.get(name) ?? fallback);
const view = VIEWS[query.get("view") ?? "t09"] ?? VIEWS.t09;
const night = number("night", 0);
const wind = number("wind", 8) * 0.514;

const started = performance.now();
const terrain = createTerrainData();
const terrainTime = performance.now() - started;

const renderer = new WebGLRenderer({ antialias: true });
renderer.setSize(innerWidth, innerHeight);
renderer.setPixelRatio(devicePixelRatio);
renderer.shadowMap.enabled = true;
document.body.appendChild(renderer.domElement);

const scene = new Scene();
const sky = new Color(night ? 0x070b16 : 0xa9c2d8);
scene.background = sky;
scene.fog = new Fog(sky, 2000, 30000);
const sun = new DirectionalLight(night ? 0x8899cc : 0xfff1dc, night ? 0.12 : 2.4);
scene.add(sun, new HemisphereLight(night ? 0x334466 : 0xbfd4ee, 0x55503c, night ? 0.25 : 1.1));

const ground = new PlaneGeometry(49104, 49104, 1023, 1023);
ground.rotateX(-Math.PI / 2);
const positions = ground.getAttribute("position") as BufferAttribute;
const colors = new Float32Array(positions.count * 3);
const tint = new Color();
for (let index = 0; index < positions.count; index++) {
    const x = positions.getX(index);
    const z = positions.getZ(index);
    const height = terrain.heights[index];
    positions.setY(index, Math.max(height, -2));
    const forest = terrain.forestDensityAt(x, z);
    tint.set(height <= 0 ? 0x2c5670 : forest > 0.4 ? 0x3d5230 : 0x6f7f45);
    if (terrain.urbanDensityAt(x, z) > 0.25) tint.set(0x8a8674);
    tint.toArray(colors, index * 3);
}
ground.setAttribute("color", new BufferAttribute(colors, 3));
ground.computeVertexNormals();
const land = new Mesh(ground, new MeshLambertMaterial({ vertexColors: true }));
land.receiveShadow = true;
scene.add(land);

const built = performance.now();
const scenery = createScenery({
    sampler: terrain,
    forestDensityAt: terrain.forestDensityAt,
    urbanDensityAt: terrain.urbanDensityAt,
    roads: terrain.roads,
});
const sceneryTime = performance.now() - built;
scene.add(scenery.group);

const camera = new PerspectiveCamera(number("fov", 65), innerWidth / innerHeight, 0.5, 60000);
camera.position.set(number("x", view[0]), number("y", view[1]), number("z", view[2]));
if (camera.position.y === 0) {
    camera.position.y = terrain.heightAt(camera.position.x, camera.position.z) + 30;
}
camera.rotation.order = "YXZ";
camera.rotation.set(
    (number("pitch", view[4]) * Math.PI) / 180,
    (-number("heading", view[3]) * Math.PI) / 180,
    0
);
sun.position.set(0.4, 0.8, 0.45);

const lighting: LightingState = {
    sunDirection: sun.position.clone().normalize(),
    sunColor: 0xffffff,
    sunIntensity: 2,
    skyColor: 0xa9c2d8,
    groundColor: 0x55503c,
    ambientIntensity: 1,
    exposure: 1,
    nightFactor: night,
};
const stats = document.getElementById("stats")!;
let time = 0;
let last = performance.now();
let frames = 0;
function frame(now: number): void {
    const delta = Math.min(0.1, (now - last) / 1000);
    last = now;
    time += delta;
    const update = performance.now();
    scenery.update(
        {
            cameraPosition: camera.position,
            aircraftPosition: camera.position,
            time,
            delta,
            groundWind: new Vector3(0, 0, wind),
            landingLightOn: false,
            aircraftOrientation: new Quaternion(),
        },
        lighting
    );
    const cost = performance.now() - update;
    renderer.render(scene, camera);
    if (frames++ % 20 === 1) {
        stats.textContent =
            `calls ${renderer.info.render.calls}  triangles ${renderer.info.render.triangles}\n` +
            `terrain ${terrainTime.toFixed(0)} ms  scenery ${sceneryTime.toFixed(0)} ms  ` +
            `update ${cost.toFixed(2)} ms  delta ${(delta * 1000).toFixed(1)} ms`;
    }
    requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
Object.assign(window, { scenery, camera, renderer });
