// Sun, sky fill and night lamps of the flight deck, expressed in the body frame.
import { DirectionalLight, HemisphereLight, PointLight, Quaternion, Vector3 } from "three";
import type { Deck } from "./deck-context.ts";

const CENTRE = new Vector3(0, 0.15, -3.45);

export function buildLighting(deck: Deck): void {
    const sun = new DirectionalLight(0xffffff, 2);
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    const camera = sun.shadow.camera;
    camera.left = camera.bottom = -1.4;
    camera.right = camera.top = 1.4;
    camera.near = 0.5;
    camera.far = 7;
    sun.shadow.bias = -0.0002;
    sun.shadow.normalBias = 0.006;
    sun.target.position.copy(CENTRE);
    const sky = new HemisphereLight(0xffffff, 0x444444, 1);
    // Light bounced around the cabin, from behind the pilots onto the panel.
    const bounce = new DirectionalLight(0xffffff, 0.5);
    bounce.position.set(-0.3, 0.9, -2.4);
    bounce.target.position.copy(CENTRE);
    const flood = new PointLight(0xff8a5c, 0, 0.9, 1.6);
    flood.position.set(-0.15, 0.27, -3.86);
    const dome = new PointLight(0xfff0dc, 0, 1.6, 1.6);
    dome.position.set(0, 0.7, -3.2);
    deck.group.add(sun, sun.target, sky, bounce, bounce.target, flood, dome);

    const toBody = new Quaternion();
    deck.updaters.push(({ state, lighting }) => {
        const night = lighting.nightFactor;
        toBody.copy(state.orientation).invert();
        sun.position
            .copy(lighting.sunDirection)
            .applyQuaternion(toBody)
            .multiplyScalar(3)
            .add(CENTRE);
        sun.color.set(lighting.sunColor);
        sun.intensity = lighting.sunIntensity;
        sky.position.set(0, 1, 0).applyQuaternion(toBody);
        sky.color.set(lighting.skyColor);
        sky.groundColor.set(lighting.groundColor);
        sky.intensity = lighting.ambientIntensity * 1.8;
        bounce.color.set(lighting.skyColor).lerp(sun.color, 0.6);
        bounce.intensity = lighting.ambientIntensity * 0.75 * (1 - night * 0.8);
        flood.intensity = night * 0.12;
        dome.intensity = night * 0.06;
        for (const material of deck.backlit)
            material.emissiveIntensity = Math.max(night * 0.55, material.userData.glow ?? 0);
    });
}
