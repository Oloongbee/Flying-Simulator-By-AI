/** The cockpit displays on their bezels. Both pilots share one texture per display type. */
import { BufferGeometry, Mesh, MeshBasicMaterial, PlaneGeometry } from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import type { CockpitOptions } from "../cockpit-options";
import { box, mesh } from "../cockpit/geometry";
import {
    createEngineDisplay,
    createNavigationDisplay,
    createPrimaryFlightDisplay,
    createStandbyDisplay,
    createSystemDisplay,
    DisplayStyle,
} from "../displays";
import type { Deck } from "./deck";
import type { Surface } from "./surface";

export type ScreenKind = "primary" | "navigation" | "engine" | "system" | "standby";

export interface ScreenPlacement {
    kind: ScreenKind;
    surface: Surface;
    x: number;
    y: number;
    size: number;
}

const FACTORIES = {
    primary: createPrimaryFlightDisplay,
    navigation: createNavigationDisplay,
    engine: createEngineDisplay,
    system: createSystemDisplay,
    standby: createStandbyDisplay,
};

export function createScreens(
    deck: Deck,
    style: DisplayStyle,
    options: CockpitOptions,
    placements: ScreenPlacement[]
): void {
    const { materials, batch } = deck;
    const quads = new Map<ScreenKind, BufferGeometry[]>();
    for (const { kind, surface, x, y, size } of placements) {
        const rim = size * 0.09;
        // Bezel as four bars around the glass, so the picture sits slightly recessed.
        for (const side of [-1, 1]) {
            const across = box(size + rim * 2, rim, 0.012, rim * 0.3);
            surface.mount(batch, across, materials.bezel, x, y + (side * (size + rim)) / 2, 0.006);
            const upright = box(rim, size, 0.012, rim * 0.3);
            surface.mount(batch, upright, materials.bezel, x + (side * (size + rim)) / 2, y, 0.006);
            surface.knob(
                batch,
                materials.darkMetal,
                materials.white,
                x + side * size * 0.38,
                y - size / 2 - rim * 0.62,
                rim * 0.28,
                0.02
            );
        }
        const quad = new PlaneGeometry(size, size).translate(x, y, 0.004);
        quad.applyMatrix4(surface.matrix);
        const list = quads.get(kind);
        if (list) list.push(quad);
        else quads.set(kind, [quad]);
    }
    for (const [kind, list] of quads) {
        const display = FACTORIES[kind]({ ...options, style });
        const material = new MeshBasicMaterial({ map: display.texture, toneMapped: false });
        const result: Mesh = mesh(mergeGeometries(list), material);
        deck.group.add(result);
        deck.updaters.push((update) => {
            const powered = update.state.busVoltage > 1;
            material.color.setScalar(powered ? 1 - update.lighting.nightFactor * 0.3 : 0);
            display.update(update);
        });
    }
}
