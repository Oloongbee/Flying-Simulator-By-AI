/** Sun with shadows, sky fill and two short-range night lamps. */
import { DirectionalLight, HemisphereLight, PointLight, Quaternion, Vector3 } from "three";
import type { Deck } from "./deck";

const SHADOW_CENTER = new Vector3(0, -0.3, -0.3);
const SHADOW_HALF = 1.9;

export interface DeckLighting {
    /** Moves the shadowed box (deck frame) into the cabin and back to the pilots with null. */
    coverCabin(center: Vector3 | null, half: number, shadows: boolean): void;
}

export function createDeckLighting(deck: Deck): DeckLighting {
    const sun = new DirectionalLight(0xffffff, 2);
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    const camera = sun.shadow.camera;
    const center = new Vector3();
    let distance = 0;
    /** Without shadows the sun would shine through the cabin walls. */
    let leak = 1;
    const aim = (target: Vector3, half: number) => {
        center.copy(target);
        distance = half * 1.84;
        camera.left = camera.bottom = -half;
        camera.right = camera.top = half;
        camera.near = 0.5;
        camera.far = distance * 2;
        camera.updateProjectionMatrix();
        sun.target.position.copy(center);
        sun.shadow.normalBias = half > SHADOW_HALF ? 0.03 : 0.012;
    };
    sun.shadow.bias = -0.0003;
    aim(SHADOW_CENTER, SHADOW_HALF);
    const sky = new HemisphereLight(0xffffff, 0x444444, 1);
    const flood = new PointLight(0xffb27a, 0, 1.1, 1.6);
    flood.position.set(0, -0.19, -0.58);
    const dome = new PointLight(0xfff0dc, 0, 2.2, 1.5);
    dome.position.set(0, 0.35, 0.05);
    deck.group.add(sun, sun.target, sky, flood, dome);

    const toBody = new Quaternion();
    deck.updaters.push(({ state, lighting }) => {
        const night = lighting.nightFactor;
        toBody.copy(state.orientation).invert();
        sun.position
            .copy(lighting.sunDirection)
            .applyQuaternion(toBody)
            .multiplyScalar(distance)
            .add(center);
        sun.color.set(lighting.sunColor);
        sun.intensity = lighting.sunIntensity * leak;
        // Tilted towards the windows so that panels facing the pilot are not left dull.
        sky.position.set(0, 1, 0.35).applyQuaternion(toBody);
        sky.color.set(lighting.skyColor).lerp(sun.color, 0.5);
        sky.groundColor.set(lighting.groundColor).lerp(sky.color, 0.35);
        sky.intensity = lighting.ambientIntensity * 2.1;
        flood.intensity = night * 0.13;
        dome.intensity = night * 0.14;
        deck.atlas.material.emissiveIntensity = night * 0.85;
    });
    return {
        coverCabin(target, half, shadows) {
            aim(target ?? SHADOW_CENTER, target ? half : SHADOW_HALF);
            leak = target && !shadows ? 0.12 : 1;
        },
    };
}
