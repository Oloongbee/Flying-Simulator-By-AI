/** Meshes of the island airports; their lights join the shared light points of the scenery. */
import {
    AdditiveBlending,
    BufferGeometry,
    Float32BufferAttribute,
    Group,
    Mesh,
    MeshBasicMaterial,
    MeshLambertMaterial,
    Vector3,
} from "three";
import type { LightSpec, PapiSpec } from "../scenery/lights";
import type { ObstacleGrid } from "../scenery/obstacles";
import { makeCanvas, toTexture } from "../scenery/textures";
import { HARBOR_AIRPORT } from "../layout";
import { buildIslandSite, MASTS, signGeometry, signTexture } from "./buildings";
import { buildCauseway } from "./landside";
import { islandLights } from "./lights";
import * as plan from "./plan";
import { createIslandSurfaces, createMarkings } from "./surfaces";

/** Horizontal distances beyond which the flat surfaces and the built-up parts are dropped. */
const SURFACE_RANGE = 40000;
const BUILDING_RANGE = 10000;

/** Soft warm pools under the floodlight masts, additive and only at night. */
function lightPools(): Mesh {
    const { canvas, paint } = makeCanvas(128, 128);
    const gradient = paint.createRadialGradient(64, 64, 0, 64, 64, 64);
    gradient.addColorStop(0, "rgba(255,214,150,1)");
    gradient.addColorStop(0.5, "rgba(255,200,130,0.45)");
    gradient.addColorStop(1, "rgba(255,190,120,0)");
    paint.fillStyle = gradient;
    paint.fillRect(0, 0, 128, 128);
    const positions: number[] = [];
    const uvs: number[] = [];
    for (const [u, v] of MASTS) {
        const corners = [
            [-1, -1],
            [-1, 1],
            [1, 1],
            [1, -1],
        ];
        for (const index of [0, 1, 2, 0, 2, 3]) {
            const [x, z] = corners[index];
            // Shifted towards the stands, north of each mast.
            positions.push(u + x * 65, plan.DECK + 0.03, v - 48 + z * 62);
            uvs.push((x + 1) / 2, (z + 1) / 2);
        }
    }
    const geometry = new BufferGeometry();
    geometry.setAttribute("position", new Float32BufferAttribute(positions, 3));
    geometry.setAttribute("uv", new Float32BufferAttribute(uvs, 2));
    const material = new MeshBasicMaterial({
        map: toTexture(canvas, false),
        transparent: true,
        depthWrite: false,
        blending: AdditiveBlending,
        polygonOffset: true,
        polygonOffsetFactor: -1.25,
        polygonOffsetUnits: -5,
    });
    const mesh = new Mesh(geometry, material);
    mesh.renderOrder = 8;
    return mesh;
}

/** The islands share all geometry and materials but the painted numbers and the name board. */
export function createIslands(obstacles: ObstacleGrid) {
    const group = new Group();
    group.name = "islands";
    const surfaces = createIslandSurfaces();
    const markings = createMarkings();
    const site = buildIslandSite();
    const buildings = new Group();

    const solidMaterial = new MeshLambertMaterial({ vertexColors: true, flatShading: true });
    const solid = new Mesh(site.solid.build(), solidMaterial);
    solid.castShadow = true;
    solid.receiveShadow = true;

    const glow = { value: 0 };
    const glassMaterial = new MeshLambertMaterial({ vertexColors: true, flatShading: true });
    glassMaterial.onBeforeCompile = (shader) => {
        shader.uniforms.glow = glow;
        shader.fragmentShader = shader.fragmentShader
            .replace("#include <common>", "#include <common>\nuniform float glow;")
            .replace(
                "#include <emissivemap_fragment>",
                "#include <emissivemap_fragment>\n" +
                    "totalEmissiveRadiance += (vColor.rgb + vec3(0.55, 0.38, 0.16)) * glow;"
            );
    };
    glassMaterial.customProgramCacheKey = () => "harbor-glass";
    const pools = lightPools();
    const poolMaterial = pools.material as MeshBasicMaterial;
    buildings.add(solid, new Mesh(site.glass.build(), glassMaterial), pools);

    const boards = signGeometry();
    const lights: LightSpec[] = [];
    const papi: PapiSpec[] = [];
    const islands = plan.ISLANDS.map((frame) => {
        const { airport } = frame;
        const sign = signTexture(airport.name);
        const signMaterial = new MeshLambertMaterial({
            map: sign,
            emissiveMap: sign,
            emissive: 0xffffff,
            emissiveIntensity: 0,
        });
        const ground = surfaces.clone();
        ground.add(markings(airport));
        const built = buildings.clone();
        built.add(new Mesh(boards, signMaterial));
        const root = new Group();
        root.add(ground, built);
        root.position.set(airport.center.x, 0, airport.center.z);
        root.rotation.y = frame.yaw;
        group.add(root);
        site.addObstacles(frame, obstacles);
        const own = islandLights(frame);
        lights.push(...own.lights);
        papi.push(...own.papi);
        return { center: airport.center, ground, built, signMaterial };
    });
    const bridge = new Mesh(buildCauseway(obstacles).build(), solidMaterial);
    bridge.castShadow = true;
    bridge.receiveShadow = true;
    group.add(bridge);

    const rangeTo = (camera: Vector3, center: Vector3): number =>
        Math.hypot(camera.x - center.x, camera.z - center.z);
    return {
        group,
        lights,
        papi,
        update(camera: Vector3, night: number): void {
            for (const { center, ground, built, signMaterial } of islands) {
                const range = rangeTo(camera, center);
                ground.visible = range < SURFACE_RANGE;
                built.visible = range < BUILDING_RANGE;
                signMaterial.emissiveIntensity = night * 0.8;
            }
            bridge.visible = rangeTo(camera, HARBOR_AIRPORT.center) < BUILDING_RANGE;
            poolMaterial.opacity = night * 0.55;
            poolMaterial.visible = night > 0.05;
            glow.value = night * 0.75;
        },
    };
}
