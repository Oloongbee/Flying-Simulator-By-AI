// Navigation, strobe, beacon and landing lights: one instanced lens mesh plus glow sprites.
import {
    AdditiveBlending,
    Color,
    Group,
    InstancedMesh,
    Matrix4,
    MeshBasicMaterial,
    SphereGeometry,
    Sprite,
    SpriteMaterial,
} from "three";
import type { AircraftState, ControlInputs } from "../../core/types.ts";
import { glowTexture } from "../exterior/textures.ts";

type Kind = "navigation" | "strobe" | "beacon" | "landing";

/** kind, x, y, z, colour, lens radius, halo size. */
const LAMPS: [Kind, number, number, number, number, number, number][] = [
    ["navigation", -8.63, 0.47, -0.3, 0xff2a1a, 0.045, 0.6],
    ["navigation", 8.63, 0.47, -0.3, 0x20ff60, 0.045, 0.6],
    ["navigation", 0, 2.46, 8.5, 0xfff4e0, 0.03, 0.45],
    ["strobe", -8.62, 0.45, 0.55, 0xffffff, 0.035, 1.8],
    ["strobe", 8.62, 0.45, 0.55, 0xffffff, 0.035, 1.8],
    ["beacon", 0, 2.56, 7.5, 0xff2010, 0.055, 1.2],
    ["beacon", 0, -0.72, 0.2, 0xff2010, 0.055, 1.2],
    ["landing", -3.35, -0.1, -0.83, 0xfff2cc, 0.06, 1.0],
];

export function buildLights() {
    const group = new Group();
    const glow = glowTexture();
    const lenses = new InstancedMesh(
        new SphereGeometry(1, 8, 6),
        new MeshBasicMaterial(),
        LAMPS.length
    );
    lenses.frustumCulled = false;
    group.add(lenses);
    const lamps = LAMPS.map(([kind, x, y, z, colour, radius, halo], i) => {
        lenses.setMatrixAt(i, new Matrix4().makeScale(radius, radius, radius).setPosition(x, y, z));
        const sprite = new Sprite(
            new SpriteMaterial({
                map: glow,
                color: colour,
                blending: AdditiveBlending,
                depthWrite: false,
                transparent: true,
            })
        );
        sprite.position.set(x, y, z);
        sprite.scale.setScalar(halo);
        group.add(sprite);
        const lit = new Color(colour);
        const unlit = new Color(colour).multiplyScalar(0.22);
        lenses.setColorAt(i, unlit);
        return { kind, sprite, lit, unlit };
    });

    const lit: Record<Kind, boolean> = {
        navigation: false,
        strobe: false,
        beacon: false,
        landing: false,
    };
    return {
        group,
        update(state: AircraftState, controls: ControlInputs) {
            const { switches } = controls;
            const running = state.engines.some((engine) => engine.running);
            const powered = switches.battery || (switches.alternator && running);
            const cycle = state.time % 1.3;
            const flash = cycle < 0.05 || (cycle > 0.14 && cycle < 0.19);
            lit.navigation = powered && switches.navigationLights;
            lit.strobe = powered && switches.strobe && flash;
            lit.beacon = powered && switches.beacon && state.time % 1 < 0.12;
            lit.landing = powered && switches.landingLight;
            for (let i = 0; i < lamps.length; i++) {
                const lamp = lamps[i];
                lamp.sprite.visible = lit[lamp.kind];
                lenses.setColorAt(i, lit[lamp.kind] ? lamp.lit : lamp.unlit);
            }
            lenses.instanceColor!.needsUpdate = true;
        },
    };
}
