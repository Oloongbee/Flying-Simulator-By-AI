/** One instanced material for houses and towers: tiled windows that light up at night. */
import { BoxGeometry, BufferGeometry, Float32BufferAttribute, MeshLambertMaterial } from "three";
import { createRandom } from "./random";
import { makeCanvas, toTexture } from "./textures";

const WINDOWS = 8;

function windowTextures() {
    const size = 512;
    const cell = size / WINDOWS;
    const random = createRandom(211);
    const day = makeCanvas(size, size);
    const night = makeCanvas(size, size);
    day.paint.fillStyle = "#e8e6e0";
    day.paint.fillRect(0, 0, size, size);
    night.paint.fillStyle = "#000000";
    night.paint.fillRect(0, 0, size, size);
    for (let column = 0; column < WINDOWS; column++) {
        for (let row = 0; row < WINDOWS; row++) {
            const x = column * cell + cell * 0.22;
            const y = row * cell + cell * 0.22;
            const tone = 52 + random() * 40;
            day.paint.fillStyle = `rgb(${tone},${tone + 14},${tone + 28})`;
            day.paint.fillRect(x, y, cell * 0.56, cell * 0.55);
            if (random() < 0.42) {
                const warm = random();
                night.paint.fillStyle =
                    warm > 0.85 ? "#b9cfe8" : `rgb(255,${180 + warm * 40},${95 + warm * 60})`;
                night.paint.globalAlpha = 0.5 + random() * 0.5;
                night.paint.fillRect(x, y, cell * 0.56, cell * 0.55);
                night.paint.globalAlpha = 1;
            }
        }
    }
    return { map: toTexture(day.canvas), glow: toTexture(night.canvas) };
}

/**
 * Instance scale is the size in metres; attribute `roofTint` colours the parts flagged by the
 * geometry attribute `roof`, the instance colour tints the walls.
 */
export function createBuildingMaterial(): MeshLambertMaterial {
    const { map, glow } = windowTextures();
    const material = new MeshLambertMaterial({
        map,
        emissiveMap: glow,
        emissive: 0xffffff,
        emissiveIntensity: 0,
    });
    material.onBeforeCompile = (shader) => {
        shader.vertexShader = shader.vertexShader
            .replace(
                "#include <common>",
                "#include <common>\nattribute float roof;\nattribute vec3 roofTint;\n" +
                    "varying vec3 surfaceTint;"
            )
            .replace(
                "#include <uv_vertex>",
                `#include <uv_vertex>
                float wallWidth = abs(normal.x) > 0.5
                    ? length(instanceMatrix[2].xyz) : length(instanceMatrix[0].xyz);
                vec2 panes = max(floor(vec2(wallWidth / 3.4,
                    length(instanceMatrix[1].xyz) / 3.1)), 1.0);
                vec2 shifted = uv * panes + floor(fract(instanceMatrix[3].xz * 0.137) * 8.0);
                vMapUv = mix(shifted / 8.0, vec2(0.004), roof);
                vEmissiveMapUv = vMapUv;
                surfaceTint = mix(instanceColor, roofTint, roof);`
            )
            .replace("#include <color_vertex>", "");
        shader.fragmentShader = shader.fragmentShader
            .replace("#include <common>", "#include <common>\nvarying vec3 surfaceTint;")
            .replace(
                "#include <map_fragment>",
                "#include <map_fragment>\ndiffuseColor.rgb *= surfaceTint;"
            )
            .replace("#include <color_fragment>", "");
    };
    return material;
}

function withRoof(geometry: BufferGeometry, roof: number[]): BufferGeometry {
    geometry.setAttribute("roof", new Float32BufferAttribute(roof, 1));
    return geometry;
}

/** Unit block with a flat roof, base at y = 0. */
export function towerGeometry(): BufferGeometry {
    const geometry = new BoxGeometry(1, 1, 1).toNonIndexed();
    geometry.translate(0, 0.5, 0);
    const normal = geometry.getAttribute("normal");
    const roof = Array.from({ length: normal.count }, (_, index) =>
        Math.abs(normal.getY(index)) > 0.5 ? 1 : 0
    );
    return withRoof(geometry, roof);
}

/** Unit gabled house: walls up to 0.65, ridge along X at 1. */
export function houseGeometry(): BufferGeometry {
    const positions: number[] = [];
    const uvs: number[] = [];
    const roof: number[] = [];
    const face = (points: number[][], texture: number[][], isRoof: number) => {
        for (let index = 1; index + 1 < points.length; index++) {
            for (const corner of [0, index, index + 1]) {
                positions.push(...points[corner]);
                uvs.push(...texture[corner]);
                roof.push(isRoof);
            }
        }
    };
    const eave = 0.62;
    const square = [
        [0, 0],
        [1, 0],
        [1, 1],
        [0, 1],
    ];
    for (const s of [1, -1]) {
        face(
            [
                [-0.5 * s, 0, 0.5 * s],
                [0.5 * s, 0, 0.5 * s],
                [0.5 * s, eave, 0.5 * s],
                [-0.5 * s, eave, 0.5 * s],
            ],
            square,
            0
        );
        face(
            [
                [0.5 * s, 0, 0.5 * s],
                [0.5 * s, 0, -0.5 * s],
                [0.5 * s, eave, -0.5 * s],
                [0.5 * s, eave, 0.5 * s],
            ],
            square,
            0
        );
        face(
            [
                [0.5 * s, eave, 0.5 * s],
                [0.5 * s, eave, -0.5 * s],
                [0.5 * s, 0.98, 0],
            ],
            [
                [0, 0],
                [0, 0],
                [0, 0],
            ],
            0
        );
        face(
            [
                [-0.55 * s, eave - 0.05, 0.58 * s],
                [0.55 * s, eave - 0.05, 0.58 * s],
                [0.55 * s, 1, 0],
                [-0.55 * s, 1, 0],
            ],
            square,
            1
        );
    }
    const geometry = new BufferGeometry();
    geometry.setAttribute("position", new Float32BufferAttribute(positions, 3));
    geometry.setAttribute("uv", new Float32BufferAttribute(uvs, 2));
    geometry.computeVertexNormals();
    return withRoof(geometry, roof);
}
