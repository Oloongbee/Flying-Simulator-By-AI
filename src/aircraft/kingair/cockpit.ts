/** King Air 350 flight deck with Pro Line 21 style screens, in the body frame. */
import { Group, MeshStandardMaterial } from "three";
import { AIRCRAFT_SPECS } from "../../core/aircraft-specs.ts";
import type { Cockpit } from "../../core/types.ts";
import type { CockpitOptions } from "../cockpit-options.ts";
import { StaticBatch } from "../cockpit/geometry.ts";
import { createMaterials } from "../cockpit/materials.ts";
import { buildControls } from "./controls.ts";
import type { Deck } from "./deck-context.ts";
import { buildLighting } from "./lighting.ts";
import { buildPanel } from "./panel.ts";
import { buildShell } from "./shell.ts";

export function createCockpit(options: CockpitOptions): Cockpit {
    const group = new Group();
    group.name = "cockpit";
    const materials = createMaterials();
    // Large trim panels: the Cessna's grain would look like stone at this scale.
    for (const material of Object.values(materials)) {
        if (material instanceof MeshStandardMaterial) material.normalScale.multiplyScalar(0.3);
    }
    const deck: Deck = {
        group,
        batch: new StaticBatch(),
        materials,
        controls: [],
        updaters: [],
        backlit: [],
        latest: null,
    };
    buildShell(deck);
    buildPanel(deck, options);
    buildControls(deck);
    buildLighting(deck);
    deck.batch.build(group);

    return {
        group,
        eyePosition: AIRCRAFT_SPECS.kingair350.eyePosition.clone(),
        controls: deck.controls,
        update(update) {
            deck.latest = update;
            for (let i = 0; i < deck.updaters.length; i++) deck.updaters[i](update);
        },
    };
}
