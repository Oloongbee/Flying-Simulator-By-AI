// Navigation lights, beacon, strobes and landing light with additive glow sprites.
import {
    AdditiveBlending,
    Color,
    Group,
    Mesh,
    MeshBasicMaterial,
    SphereGeometry,
    Sprite,
    SpriteMaterial,
    Vector3,
} from "three";
import type { AircraftState, ControlInputs } from "../../core/types.ts";
import { glowTexture } from "./textures.ts";

export interface Lights {
    group: Group;
    update(state: AircraftState, controls: ControlInputs): void;
}

export function buildLights(): Lights {
    const group = new Group();
    const glow = glowTexture();
    const bulb = new SphereGeometry(1, 10, 8);

    const lamp = (position: Vector3, colour: number, radius: number, halo: number) => {
        const material = new MeshBasicMaterial();
        const lens = new Mesh(bulb, material);
        lens.position.copy(position);
        lens.scale.setScalar(radius);
        const sprite = new Sprite(
            new SpriteMaterial({
                map: glow,
                color: colour,
                blending: AdditiveBlending,
                depthWrite: false,
                transparent: true,
            })
        );
        sprite.position.copy(position);
        sprite.scale.setScalar(halo);
        group.add(lens, sprite);
        const lit = new Color(colour);
        const unlit = new Color(colour).multiplyScalar(0.22);
        return (on: boolean) => {
            material.color.copy(on ? lit : unlit);
            sprite.visible = on;
        };
    };

    const tipY = 0.8;
    const navigation = [
        lamp(new Vector3(-5.5, tipY, 0.12), 0xff2a1a, 0.035, 0.45),
        lamp(new Vector3(5.5, tipY, 0.12), 0x20ff60, 0.035, 0.45),
        lamp(new Vector3(0, 0.2, 5.9), 0xfff4e0, 0.022, 0.35),
    ];
    const strobes = [
        lamp(new Vector3(-5.49, tipY, 0.32), 0xffffff, 0.03, 1.4),
        lamp(new Vector3(5.49, tipY, 0.32), 0xffffff, 0.03, 1.4),
    ];
    const beacon = lamp(new Vector3(0, 1.47, 5.45), 0xff2010, 0.045, 0.9);
    const landing = lamp(new Vector3(-3.0, 0.745, -0.355), 0xfff2cc, 0.05, 0.8);

    return {
        group,
        update(state, controls) {
            const { switches } = controls;
            const powered = switches.battery || (switches.alternator && state.engine.running);
            const cycle = state.time % 1.3;
            const flash = cycle < 0.05 || (cycle > 0.14 && cycle < 0.19);
            navigation.forEach((set) => set(powered && switches.navigationLights));
            strobes.forEach((set) => set(powered && switches.strobe && flash));
            beacon(powered && switches.beacon && state.time % 1 < 0.12);
            landing(powered && switches.landingLight);
        },
    };
}
