/** Replaces the even sky light inside an aircraft with light that comes from somewhere. */
import type { IUniform, MeshStandardMaterial } from "three";

export type Uniforms = Record<string, IUniform>;

/**
 * `glsl` defines two functions that get a place and a normal in the frame of the scene:
 * `vec3 interiorLight(vec3 place, vec3 normal, vec3 even)` returns the irradiance, where `even`
 * is the plain sky light; `float interiorSun(vec3 place)` returns how strongly the sun and the
 * lamps shine there, 1 being as strong as outside.
 */
export function lightInterior(
    material: MeshStandardMaterial,
    key: string,
    uniforms: Uniforms,
    glsl: string
): void {
    material.customProgramCacheKey = () => key;
    material.onBeforeCompile = (shader) => {
        Object.assign(shader.uniforms, uniforms);
        shader.vertexShader = shader.vertexShader
            .replace("#include <common>", "#include <common>\nvarying vec3 vInteriorPlace;")
            .replace(
                "#include <project_vertex>",
                `#include <project_vertex>
                vec4 interiorPlace = vec4(transformed, 1.0);
                #ifdef USE_INSTANCING
                    interiorPlace = instanceMatrix * interiorPlace;
                #endif
                vInteriorPlace = (modelMatrix * interiorPlace).xyz;`
            );
        shader.fragmentShader = shader.fragmentShader
            .replace(
                "#include <lights_physical_pars_fragment>",
                `#include <lights_physical_pars_fragment>
                varying vec3 vInteriorPlace;
                ${glsl}`
            )
            .replace(
                "#include <lights_fragment_begin>",
                `#include <lights_fragment_begin>
                irradiance = interiorLight(
                    vInteriorPlace,
                    transformNormalByInverseViewMatrix(geometryNormal, viewMatrix),
                    irradiance
                );
                float sunStrength = interiorSun(vInteriorPlace);
                reflectedLight.directDiffuse *= sunStrength;
                reflectedLight.directSpecular *= sunStrength;`
            );
    };
}
