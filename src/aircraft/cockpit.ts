/** Cessna 172 cockpit with steam gauges, in the body frame. */
import { Group, MeshStandardMaterial, Vector3 } from "three";
import type { Cockpit } from "../core/types";
import { createCabin } from "./cockpit/cabin";
import { createControls } from "./cockpit/controls";
import { createDisplays } from "./cockpit/displays";
import { createEngineInstruments } from "./cockpit/engine-instruments";
import { createFlightInstruments, Updater } from "./cockpit/flight-instruments";
import type { PanelContext } from "./cockpit/gauge";
import { StaticBatch } from "./cockpit/geometry";
import { createCourseIndicator } from "./cockpit/heading";
import { createLighting } from "./cockpit/lighting";
import { createMaterials } from "./cockpit/materials";
import { createPanel } from "./cockpit/panel";

export function createCockpit(options: {
    mapCanvas: HTMLCanvasElement;
    mapExtent: number;
}): Cockpit {
    const group = new Group();
    group.name = "cockpit";
    const materials = createMaterials();
    const backlit: MeshStandardMaterial[] = [];
    const context: PanelContext = { group, materials, backlit, batch: new StaticBatch() };

    createPanel(context);
    const cabin = createCabin(context);
    const controls = createControls(context);
    const updaters: Updater[] = [
        ...createFlightInstruments(context),
        ...createEngineInstruments(context),
        createCourseIndicator(context),
        createDisplays(context, options.mapCanvas, options.mapExtent),
        cabin,
        controls.update,
        createLighting(group, backlit, materials.needle),
    ];
    context.batch.build(group);

    return {
        group,
        eyePosition: new Vector3(-0.27, 0.36, -0.2),
        controls: controls.controls,
        update(update) {
            for (let i = 0; i < updaters.length; i++) updaters[i](update);
        },
    };
}
