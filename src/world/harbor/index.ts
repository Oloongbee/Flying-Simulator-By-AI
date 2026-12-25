/** The harbor airport's meshes; its lights join the shared light points of the scenery. */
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
import type { ObstacleGrid } from "../scenery/obstacles";
import { makeCanvas, toTexture } from "../scenery/textures";
import { buildHarborSite, MASTS, signGeometry } from "./buildings";
import { harborLights } from "./lights";
import * as plan from "./plan";
import { createHarborSurfaces } from "./surfaces";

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
            positions.push(
                plan.CENTRE_EAST + u + x * 65,
                plan.DECK + 0.03,
                plan.CENTRE_SOUTH + v - 48 + z * 62
            );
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

export function createHarbor(obstacles: ObstacleGrid) {
    const group = new Group();
    group.name = "harbor";
    const surfaces = createHarborSurfaces();
    const site = buildHarborSite(obstacles);
    const buildings = new Group();

    const solid = new Mesh(
        site.solid.build(),
        new MeshLambertMaterial({ vertexColors: true, flatShading: true })
    );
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
    const glass = new Mesh(site.glass.build(), glassMaterial);

    const sign = signGeometry();
    const signMaterial = new MeshLambertMaterial({
        map: sign.texture,
        emissiveMap: sign.texture,
        emissive: 0xffffff,
        emissiveIntensity: 0,
    });
    const pools = lightPools();
    buildings.add(solid, glass, new Mesh(sign.geometry, signMaterial), pools);
    group.add(surfaces, buildings);

    const centre = new Vector3(plan.CENTRE_EAST, plan.DECK, plan.CENTRE_SOUTH);
    return {
        group,
        ...harborLights(),
        update(camera: Vector3, night: number): void {
            const range = Math.hypot(camera.x - centre.x, camera.z - centre.z);
            surfaces.visible = range < SURFACE_RANGE;
            buildings.visible = range < BUILDING_RANGE;
            pools.visible = night > 0.05;
            (pools.material as MeshBasicMaterial).opacity = night * 0.55;
            signMaterial.emissiveIntensity = night * 0.8;
            glow.value = night * 0.75;
        },
    };
}
