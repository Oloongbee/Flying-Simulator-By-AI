/** Lambert material patched with heightmap displacement and procedural ground colouring. */
import { MeshLambertMaterial, type Texture } from "three";
import {
    HEIGHTMAP_SIZE,
    HOME_FLAT_RADIUS,
    NORTH_AIRPORT,
    VALLEY_AIRPORT,
    VALLEY_FLAT_RADIUS,
} from "./layout";
import { WORLD_EXTENT } from "./layout";
import { CELL_SIZE, GRID_ORIGIN } from "./terrain-data";
import { MORPH_END, MORPH_START } from "./terrain-mesh";
import { TERRAIN_COLOR_GLSL } from "./terrain-color";
import { ROAD_RANGE } from "./terrain-textures";

export interface TerrainTextures {
    heightMap: Texture;
    reliefMap: Texture;
    landMap: Texture;
    noiseMap: Texture;
}

const VERTEX_PARS = /* glsl */ `
#include <common>
uniform highp sampler2D heightMap;
varying vec3 vGround;

// Same bilinear interpolation as the physics, on the same texels.
float groundHeight(vec2 world) {
    vec2 grid = clamp((world - ${GRID_ORIGIN.toFixed(1)}) / ${CELL_SIZE.toFixed(1)}, 0.0, ${(HEIGHTMAP_SIZE - 1).toFixed(1)});
    vec2 base = min(floor(grid), ${(HEIGHTMAP_SIZE - 2).toFixed(1)});
    vec2 t = grid - base;
    ivec2 texel = ivec2(base);
    float near = mix(texelFetch(heightMap, texel, 0).r, texelFetch(heightMap, texel + ivec2(1, 0), 0).r, t.x);
    float far = mix(texelFetch(heightMap, texel + ivec2(0, 1), 0).r, texelFetch(heightMap, texel + ivec2(1, 1), 0).r, t.x);
    return mix(near, far, t.y);
}
`;

const VERTEX = /* glsl */ `
float spacing = modelMatrix[0][0];
vec2 origin = modelMatrix[3].xz;
vec2 world = origin + position.xz * spacing;
vec2 offset = abs(world - cameraPosition.xz) / spacing;
float morph = clamp((max(offset.x, offset.y) - ${MORPH_START.toFixed(1)}) / ${(MORPH_END - MORPH_START).toFixed(1)}, 0.0, 1.0);
world -= mod(floor(world / spacing + 0.5), 2.0) * spacing * morph;
float height = groundHeight(world);
vec3 transformed = vec3((world.x - origin.x) / spacing, height, (world.y - origin.y) / spacing);
vGround = vec3(world.x, height, world.y);
`;

export function createTerrainMaterial(textures: TerrainTextures): MeshLambertMaterial {
    const material = new MeshLambertMaterial();
    material.onBeforeCompile = (shader) => {
        for (const [name, value] of Object.entries(textures)) shader.uniforms[name] = { value };
        shader.vertexShader = shader.vertexShader
            .replace("#include <common>", VERTEX_PARS)
            .replace("#include <begin_vertex>", VERTEX);
        shader.fragmentShader = shader.fragmentShader
            .replace(
                "#include <common>",
                `#include <common>
                #define WORLD_EXTENT ${WORLD_EXTENT.toFixed(1)}
                #define ROAD_RANGE ${ROAD_RANGE.toFixed(1)}
                #define HOME_RADIUS ${HOME_FLAT_RADIUS.toFixed(1)}
                #define VALLEY_RADIUS ${VALLEY_FLAT_RADIUS.toFixed(1)}
                const vec2 VALLEY_FIELD = vec2(${VALLEY_AIRPORT.center.x.toFixed(1)}, ${VALLEY_AIRPORT.center.z.toFixed(1)});
                const vec2 NORTH_FIELD = vec2(${NORTH_AIRPORT.center.x.toFixed(1)}, ${NORTH_AIRPORT.center.z.toFixed(1)});
                ${TERRAIN_COLOR_GLSL}`
            )
            .replace(
                "#include <map_fragment>",
                `vec3 groundNormal;
                diffuseColor.rgb = groundColour(groundNormal);`
            )
            .replace(
                "#include <normal_fragment_maps>",
                "normal = normalize(mat3(viewMatrix) * groundNormal);"
            );
    };
    material.customProgramCacheKey = () => "terrain";
    return material;
}
