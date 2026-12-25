/** Sun with shadows, sky fill and two short-range night lamps. */
import { DirectionalLight, HemisphereLight, PointLight, Quaternion, Vector3 } from "three";
import type { Deck } from "./deck";

const SHADOW_CENTER = new Vector3(0, -0.3, -0.3);

export function createDeckLighting(deck: Deck): void {
    const sun = new DirectionalLight(0xffffff, 2);
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    const camera = sun.shadow.camera;
    camera.left = camera.bottom = -1.9;
    camera.right = camera.top = 1.9;
    camera.near = 0.5;
    camera.far = 7;
    sun.shadow.bias = -0.0003;
    sun.shadow.normalBias = 0.012;
    sun.target.position.copy(SHADOW_CENTER);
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
            .multiplyScalar(3.5)
            .add(SHADOW_CENTER);
        sun.color.set(lighting.sunColor);
        sun.intensity = lighting.sunIntensity;
        // Tilted towards the windows so that panels facing the pilot are not left dull.
        sky.position.set(0, 1, 0.35).applyQuaternion(toBody);
        sky.color.set(lighting.skyColor).lerp(sun.color, 0.5);
        sky.groundColor.set(lighting.groundColor).lerp(sky.color, 0.35);
        sky.intensity = lighting.ambientIntensity * 2.1;
        flood.intensity = night * 0.13;
        dome.intensity = night * 0.14;
        deck.atlas.material.emissiveIntensity = night * 0.85;
    });
}
