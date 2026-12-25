/**
 * World viewer. Query: x, y, z (camera), heading, pitch (degrees), time (dawn|noon|dusk|night),
 * agl=1 (y is height above ground), map=1 (show chart), shadow (half size in metres),
 * preset=threshold|final|above|terminal|night (harbor airport; other parameters override it).
 * In the console: view({ x, y, z, heading, pitch, time, agl }) re-aims without reloading.
 */
import {
    ACESFilmicToneMapping,
    BoxGeometry,
    Mesh,
    MeshLambertMaterial,
    PerspectiveCamera,
    Quaternion,
    Vector3,
    WebGLRenderer,
} from "three";
import type { TimeOfDay } from "../src/core/types";
import { createWorld } from "../src/world/world";

const query = new URLSearchParams(location.search);
const info = document.getElementById("info") as HTMLDivElement;
const renderer = new WebGLRenderer({ antialias: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.setSize(innerWidth, innerHeight);
renderer.toneMapping = ACESFilmicToneMapping;
document.body.appendChild(renderer.domElement);
const camera = new PerspectiveCamera(65, innerWidth / innerHeight, 0.5, 60000);
camera.rotation.order = "YXZ";
addEventListener("resize", () => {
    renderer.setSize(innerWidth, innerHeight);
    camera.aspect = innerWidth / innerHeight;
    camera.updateProjectionMatrix();
});

const started = performance.now();
const world = await createWorld(renderer, (fraction, label) => {
    info.textContent = `${label} ${Math.round(fraction * 100)}%`;
});
const loadTime = performance.now() - started;

// A small block in front of the camera stands in for the aircraft, to check shadows.
const marker = new Mesh(new BoxGeometry(6, 1, 4), new MeshLambertMaterial({ color: 0xdddddd }));
marker.castShadow = true;
world.scene.add(marker);

interface View {
    x?: number;
    y?: number;
    z?: number;
    heading?: number;
    pitch?: number;
    time?: TimeOfDay;
    agl?: number;
}

function view(next: View): void {
    const x = next.x ?? camera.position.x;
    const z = next.z ?? camera.position.z;
    const y = next.y ?? camera.position.y;
    camera.position.set(x, next.agl ? world.sampler.heightAt(x, z) + y : y, z);
    if (next.heading !== undefined) camera.rotation.y = (-next.heading * Math.PI) / 180;
    if (next.pitch !== undefined) camera.rotation.x = (next.pitch * Math.PI) / 180;
    if (next.time) {
        world.setTimeOfDay(next.time);
        renderer.toneMappingExposure = world.lighting.exposure;
    }
}
const PRESETS: Record<string, View> = {
    threshold: { x: 4110, y: 16, z: 10500, heading: 90, pitch: 0 },
    final: { x: 1520, y: 185, z: 10500, heading: 90, pitch: -3 },
    above: { x: 6000, y: 2600, z: 12800, heading: 0, pitch: -50 },
    terminal: { x: 5080, y: 70, z: 10760, heading: 140, pitch: -9 },
    night: { x: 2400, y: 230, z: 10500, heading: 90, pitch: -4, time: "night" },
};
const preset: View = PRESETS[query.get("preset") ?? ""] ?? {};
world.setShadowExtent(Number(query.get("shadow") ?? 45));
const read = (name: keyof View, fallback: number): number =>
    Number(query.get(name) ?? preset[name] ?? fallback);
view({
    x: read("x", -780),
    y: read("y", 14),
    z: read("z", 0),
    heading: read("heading", 90),
    pitch: read("pitch", 0),
    time: (query.get("time") ?? preset.time ?? "noon") as TimeOfDay,
    agl: read("agl", 0),
});
if (query.has("map")) {
    world.mapCanvas.style.cssText = "position:fixed;right:0;top:0;width:min(100vh,100vw)";
    document.body.appendChild(world.mapCanvas);
}

const wind = new Vector3(4, 0, 1);
const orientation = new Quaternion();
const forward = new Vector3();
let last = performance.now();
let frames = 0;
let accumulated = 0;
let fps = 0;
let simulated = 0;
renderer.setAnimationLoop((now: number) => {
    const delta = Math.min(0.1, Math.max(0, (now - last) / 1000));
    last = now;
    simulated += delta;
    accumulated += delta;
    frames++;
    camera.getWorldDirection(forward);
    marker.position.copy(camera.position).addScaledVector(forward, 25);
    marker.position.y = Math.max(
        world.sampler.heightAt(marker.position.x, marker.position.z) + 3,
        camera.position.y - 6
    );
    world.update({
        cameraPosition: camera.position,
        aircraftPosition: marker.position,
        time: simulated,
        delta,
        groundWind: wind,
        landingLightOn: false,
        aircraftOrientation: orientation,
    });
    renderer.render(world.scene, camera);
    if (accumulated > 1) {
        fps = frames / accumulated;
        frames = 0;
        accumulated = 0;
    }
    info.textContent =
        `加载 ${loadTime.toFixed(0)} ms  ${fps.toFixed(0)} fps\n` +
        `三角形 ${renderer.info.render.triangles}  调用 ${renderer.info.render.calls}\n` +
        `云中 ${world.cloudDensityAt(camera.position).toFixed(2)}`;
});
Object.assign(window, { view, world, renderer, camera });
