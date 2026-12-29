/** Navigation, strobe, beacon and landing lights with additive halos. */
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
    type Material,
} from "three";
import type { AircraftState, ControlInputs } from "../../core/types";
import { glowTexture } from "../exterior/textures";

export function buildLights() {
    const group = new Group();
    const materials: Material[] = [];
    const bulb = new SphereGeometry(1, 8, 6);
    const glow = glowTexture();
    const lamp = (at: Vector3, colour: number, radius: number, halo: number) => {
        const material = new MeshBasicMaterial();
        const lens = new Mesh(bulb, material);
        lens.position.copy(at);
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
        sprite.position.copy(at);
        sprite.scale.setScalar(halo);
        const part = new Group();
        part.add(lens, sprite);
        group.add(part);
        materials.push(material, sprite.material);
        const lit = new Color(colour);
        const unlit = new Color(colour).multiplyScalar(0.25);
        return (on: boolean) => {
            material.color.copy(on ? lit : unlit);
            sprite.visible = on;
        };
    };
    const red = lamp(new Vector3(-4.93, 0.04, 0.9), 0xff2a1a, 0.035, 0.6);
    const green = lamp(new Vector3(4.93, 0.04, 0.9), 0x20ff60, 0.035, 0.6);
    const tail = lamp(new Vector3(0, 0.76, 6.1), 0xfff4e0, 0.03, 0.45);
    const strobe = lamp(new Vector3(0, 2.98, 5.3), 0xffffff, 0.035, 1.8);
    const beacon = lamp(new Vector3(0, -1.17, 0.9), 0xff2010, 0.045, 0.9);
    // Landing light on the nose gear; stowed with it.
    const landing = lamp(new Vector3(0, -1.2, -3.1), 0xfff2cc, 0.05, 0.9);

    return {
        group,
        materials,
        update(state: AircraftState, controls: ControlInputs) {
            const { switches } = controls;
            const powered = switches.battery || (switches.alternator && state.engine.running);
            const cycle = state.time % 1.3;
            const flash = cycle < 0.05 || (cycle > 0.14 && cycle < 0.19);
            const position = powered && switches.navigationLights;
            red(position);
            green(position);
            tail(position);
            strobe(powered && switches.strobe && flash);
            beacon(powered && switches.beacon && state.time % 1 < 0.12);
            landing(powered && switches.landingLight && state.gearPosition > 0.9);
        },
    };
}
