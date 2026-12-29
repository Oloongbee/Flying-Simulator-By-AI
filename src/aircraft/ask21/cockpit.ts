/** ASK 21 front cockpit, in the body frame. */
import { ExtrudeGeometry, Group, MeshStandardMaterial, Shape, Vector3 } from "three";
import type { Cockpit } from "../../core/types";
import type { Updater } from "../cockpit/flight-instruments";
import type { PanelContext } from "../cockpit/gauge";
import { box, knob, StaticBatch } from "../cockpit/geometry";
import { createLighting } from "../cockpit/lighting";
import { createMaterials } from "../cockpit/materials";
import { createControls } from "./cockpit-controls";
import { createInstruments } from "./cockpit-instruments";
import { createTub } from "./cockpit-tub";
import { buildYawString } from "./exterior-body";

const PANEL_CENTRE = new Vector3(0, 0.095, -2.02);
const PANEL_TILT = -0.34;
/** The gauge helpers draw on a plane at this depth. */
const GAUGE_PLANE = 0.8;

/** Mushroom cap: a wide, round shouldered head for the gauges. */
function mushroom(): ExtrudeGeometry {
    const shape = new Shape();
    shape.moveTo(-0.2, -0.125);
    shape.lineTo(0.2, -0.125);
    shape.quadraticCurveTo(0.245, -0.12, 0.243, -0.03);
    shape.bezierCurveTo(0.235, 0.085, 0.13, 0.135, 0, 0.135);
    shape.bezierCurveTo(-0.13, 0.135, -0.235, 0.085, -0.243, -0.03);
    shape.quadraticCurveTo(-0.245, -0.12, -0.2, -0.125);
    return new ExtrudeGeometry(shape, {
        depth: 0.05,
        bevelEnabled: true,
        bevelThickness: 0.006,
        bevelSize: 0.006,
        bevelSegments: 2,
        curveSegments: 24,
    });
}

export function createCockpit(): Cockpit {
    const group = new Group();
    group.name = "cockpit";
    const materials = createMaterials();
    const backlit: MeshStandardMaterial[] = [];
    const context: PanelContext = { group, materials, backlit, batch: new StaticBatch() };

    createTub(context);

    const tilted = new Group();
    tilted.position.copy(PANEL_CENTRE);
    tilted.rotation.x = PANEL_TILT;
    const face = new Group();
    face.position.z = GAUGE_PLANE;
    tilted.add(face);
    group.add(tilted);
    const panel: PanelContext = { group: face, materials, backlit, batch: new StaticBatch() };
    const panelPaint = new MeshStandardMaterial({ color: 0x2b2e33, roughness: 0.7 });
    panel.batch.add(mushroom(), panelPaint, [0, 0, -GAUGE_PLANE - 0.057]);
    // Air vent knob and master switch.
    panel.batch.add(knob(0.012, 0.012), materials.metal, [0.19, -0.098, -0.796]);
    panel.batch.add(knob(0.005, 0.016), materials.bezel, [0.19, -0.098, -0.792]);
    panel.batch.add(box(0.008, 0.018, 0.012, 0.002), materials.red, [0.165, -0.1, -0.795]);
    const instruments = createInstruments(panel);
    panel.batch.build(face);

    // Pedestal carrying the mushroom.
    context.batch.add(box(0.15, 0.46, 0.09, 0.025), panelPaint, [0, -0.25, -2.06]);
    const controls = createControls(context);

    const yawMaterial = new MeshStandardMaterial({ color: 0xd8222a, roughness: 0.6 });
    const yawString = buildYawString(yawMaterial);
    group.add(yawString.group);

    const lights = new Group();
    lights.position.set(0, 0.05, -1.25);
    group.add(lights);
    const updaters: Updater[] = [
        ...instruments,
        controls.update,
        createLighting(lights, backlit, materials.needle),
        ({ state }) => yawString.update(state.sideslip, state.indicatedAirspeed, state.time),
    ];
    context.batch.build(group);

    return {
        group,
        eyePosition: new Vector3(0, 0.45, -1.35),
        controls: controls.controls,
        update(update) {
            for (let i = 0; i < updaters.length; i++) updaters[i](update);
        },
    };
}
