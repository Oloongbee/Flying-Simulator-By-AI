/** Sun with shadows, sky fill and night lamps, all expressed in the body frame. */
import {
    DirectionalLight,
    Group,
    HemisphereLight,
    MeshStandardMaterial,
    PointLight,
    Quaternion,
    Vector3,
} from "three";
import type { Updater } from "./flight-instruments";

const SHADOW_CENTER = new Vector3(0, 0, -0.35);

export function createLighting(
    group: Group,
    backlit: MeshStandardMaterial[],
    needle: MeshStandardMaterial
): Updater {
    const sun = new DirectionalLight(0xffffff, 2);
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    const camera = sun.shadow.camera;
    camera.left = camera.bottom = -1.3;
    camera.right = camera.top = 1.3;
    camera.near = 0.5;
    camera.far = 6;
    sun.shadow.bias = -0.0002;
    sun.shadow.normalBias = 0.004;
    sun.target.position.copy(SHADOW_CENTER);
    const sky = new HemisphereLight(0xffffff, 0x444444, 1);
    // Light bounced around the cabin, coming from behind the pilot onto the panel.
    const bounce = new DirectionalLight(0xffffff, 0.5);
    bounce.position.set(-0.3, 0.55, 1);
    bounce.target.position.copy(SHADOW_CENTER);
    const flood = new PointLight(0xff5a3c, 0, 0.9, 1.6);
    // Tucked under the glareshield so it washes the panel and not the bright door posts.
    flood.position.set(-0.12, 0.08, -0.6);
    const dome = new PointLight(0xfff0dc, 0, 1.4, 1.6);
    dome.position.set(-0.3, 0.35, -0.45);
    group.add(sun, sun.target, sky, bounce, bounce.target, flood, dome);

    const toBody = new Quaternion();
    return ({ state, lighting }) => {
        const night = lighting.nightFactor;
        toBody.copy(state.orientation).invert();
        sun.position
            .copy(lighting.sunDirection)
            .applyQuaternion(toBody)
            .multiplyScalar(3)
            .add(SHADOW_CENTER);
        sun.color.set(lighting.sunColor);
        sun.intensity = lighting.sunIntensity;
        sky.position.set(0, 1, 0).applyQuaternion(toBody);
        sky.color.set(lighting.skyColor);
        sky.groundColor.set(lighting.groundColor);
        // The cabin receives more reflected light than an outdoor surface of the same ambient.
        sky.intensity = lighting.ambientIntensity * 1.35;
        bounce.color.set(lighting.skyColor).lerp(sun.color, 0.6);
        bounce.intensity = lighting.ambientIntensity * 0.75 * (1 - night * 0.8);
        flood.intensity = night * 0.1;
        dome.intensity = night * 0.05;
        for (const material of backlit) material.emissiveIntensity = night * 0.55;
        needle.emissiveIntensity = night * 0.45;
    };
}
