// Navigation lights, beacons, strobes and landing lights: one lens mesh and one glow cloud.
import {
    AdditiveBlending,
    BufferAttribute,
    BufferGeometry,
    Color,
    Group,
    Mesh,
    MeshBasicMaterial,
    Points,
    PointsMaterial,
    SphereGeometry,
    Vector3,
} from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import type { AircraftState, ControlInputs } from "../../core/types.ts";
import { glowTexture } from "../exterior/textures.ts";
import { panelAt } from "./wings.ts";
import { stationAt } from "./body.ts";
import type { AirlinerConfig } from "./types.ts";

type Kind = "navigation" | "strobe" | "beacon" | "landing";

interface Lamp {
    kind: Kind;
    position: Vector3;
    colour: number;
}

function placeLamps(config: AirlinerConfig): Lamp[] {
    const { stations, winglet } = config.wing;
    const tip = stations[stations.length - 1];
    const [tipX, tipY, tipZ, tipChord] = tip;
    const tail = config.fuselage[config.fuselage.length - 1];
    const rootX = stations[0][0] + 0.6;
    const root = panelAt(stations, rootX, 1);
    const middle = (config.bellyFairing.from + config.bellyFairing.to) / 2;
    const crown = stationAt(config.fuselage, middle)[2];
    const lamps: Lamp[] = [
        { kind: "navigation", colour: 0xff2a1a, position: new Vector3(-tipX - 0.05, tipY, tipZ) },
        { kind: "navigation", colour: 0x20ff60, position: new Vector3(tipX + 0.05, tipY, tipZ) },
        {
            kind: "navigation",
            colour: 0xfff4e0,
            position: new Vector3(0, (tail[2] + tail[3]) / 2, tail[0] + 0.25),
        },
        { kind: "beacon", colour: 0xff2010, position: new Vector3(0, crown + 0.08, middle) },
        {
            kind: "beacon",
            colour: 0xff2010,
            position: new Vector3(0, config.bellyFairing.bottom - 0.05, middle),
        },
    ];
    for (const side of [-1, 1]) {
        const top = winglet[winglet.length - 1];
        lamps.push({
            kind: "strobe",
            colour: 0xffffff,
            position: new Vector3(side * tipX, tipY - 0.05, tipZ + tipChord),
        });
        lamps.push({
            kind: "navigation",
            colour: side < 0 ? 0xff2a1a : 0x20ff60,
            position: new Vector3(side * top[0], top[1], top[2]),
        });
        lamps.push({
            kind: "landing",
            colour: 0xfff2cc,
            position: new Vector3(side * rootX, root.leadingEdge.y, root.leadingEdge.z - 0.08),
        });
    }
    return lamps;
}

export function buildLights(config: AirlinerConfig) {
    const lamps = placeLamps(config);
    const bulbs = lamps.map(({ position }) =>
        new SphereGeometry(config.halo * 0.04, 8, 6).translate(position.x, position.y, position.z)
    );
    const perBulb = bulbs[0].getAttribute("position").count;
    const lenses = mergeGeometries(bulbs);
    const lensColours = new BufferAttribute(new Float32Array(perBulb * lamps.length * 3), 3);
    lenses.setAttribute("color", lensColours);
    const glows = new BufferGeometry();
    const at = new Float32Array(lamps.flatMap((lamp) => lamp.position.toArray()));
    glows.setAttribute("position", new BufferAttribute(at, 3));
    const glowColours = new BufferAttribute(new Float32Array(lamps.length * 3), 3);
    glows.setAttribute("color", glowColours);

    const lensMaterial = new MeshBasicMaterial({ vertexColors: true });
    const glowMaterial = new PointsMaterial({
        map: glowTexture(),
        size: config.halo,
        vertexColors: true,
        blending: AdditiveBlending,
        transparent: true,
        depthWrite: false,
    });
    const group = new Group();
    const cloud = new Points(glows, glowMaterial);
    cloud.frustumCulled = false;
    group.add(new Mesh(lenses, lensMaterial), cloud);

    const colour = new Color();
    let previous = -1;
    let inside = false;
    return {
        group,
        /** Seen from inside, the glow of the lamps on the centre line would reach into the cabin. */
        setInside(value: boolean) {
            if (value === inside) return;
            inside = value;
            previous = -1;
        },
        materials: [lensMaterial, glowMaterial],
        update(state: AircraftState, controls: ControlInputs) {
            const { switches } = controls;
            const powered = switches.battery || (switches.alternator && state.engine.running);
            const cycle = state.time % 1.3;
            const on: Record<Kind, boolean> = {
                navigation: powered && switches.navigationLights,
                strobe:
                    powered && switches.strobe && (cycle < 0.05 || (cycle > 0.14 && cycle < 0.19)),
                beacon: powered && switches.beacon && state.time % 1 < 0.12,
                landing: powered && switches.landingLight,
            };
            const mask =
                Number(on.navigation) +
                2 * Number(on.strobe) +
                4 * Number(on.beacon) +
                8 * Number(on.landing);
            if (mask === previous) return;
            previous = mask;
            for (let i = 0; i < lamps.length; i++) {
                const lit = on[lamps[i].kind];
                const hidden = inside && lamps[i].position.x === 0;
                colour.setHex(lit && !hidden ? lamps[i].colour : 0);
                glowColours.setXYZ(i, colour.r, colour.g, colour.b);
                colour.setHex(lamps[i].colour);
                if (!lit) colour.multiplyScalar(0.22);
                for (let k = 0; k < perBulb; k++) {
                    lensColours.setXYZ(i * perBulb + k, colour.r, colour.g, colour.b);
                }
            }
            glowColours.needsUpdate = lensColours.needsUpdate = true;
        },
    };
}
