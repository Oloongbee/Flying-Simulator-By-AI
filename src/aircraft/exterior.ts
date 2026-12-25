// Exterior airframe of the Cessna 172S, fully procedural.
import { Group, Mesh, Sprite, type Material } from "three";
import type { AircraftExterior, AircraftState, ControlInputs } from "../core/types.ts";
import { buildCabin, buildDetails } from "./exterior/details.ts";
import { buildFuselage } from "./exterior/fuselage.ts";
import { buildGear } from "./exterior/gear.ts";
import { buildLights } from "./exterior/lights.ts";
import { createMaterials } from "./exterior/materials.ts";
import { buildPropeller } from "./exterior/propeller.ts";
import { buildTail } from "./exterior/tail.ts";
import { buildWing } from "./exterior/wing.ts";

const DEGREES = Math.PI / 180;

export function createExterior(): AircraftExterior {
    const materials = createMaterials();
    const fuselage = buildFuselage(materials);
    const wing = buildWing(materials);
    const tail = buildTail(materials);
    const gear = buildGear(materials);
    const propeller = buildPropeller(materials);
    const lights = buildLights();
    const cabin = buildCabin(materials);

    const group = new Group();
    group.add(
        fuselage.group,
        wing.group,
        tail.group,
        gear.group,
        propeller.group,
        lights.group,
        buildDetails(materials),
        cabin
    );

    const used = new Set<Material>();
    group.traverse((object) => {
        if (object instanceof Mesh || object instanceof Sprite) used.add(object.material);
    });
    const depthWrites = new Map([...used].map((material) => [material, material.depthWrite]));
    let hidden = false;

    // Flap hinge points are stored so the Fowler travel can be added to them.
    const flapHomes = wing.flaps.map((flap) => flap.group.position.clone());
    const glassOpacity = materials.glass.opacity;

    return {
        group,
        update(state: AircraftState, controls: ControlInputs) {
            const [left, right] = wing.ailerons;
            const aileron = controls.aileron;
            // Differential: the up-going aileron travels further (20 up, 15 down).
            right.setAngle(-aileron * (aileron > 0 ? 20 : 15) * DEGREES);
            left.setAngle(aileron * (aileron < 0 ? 20 : 15) * DEGREES);
            tail.elevator.setAngle(state.surfaces.elevator);
            tail.rudder.setAngle(-state.surfaces.rudder);
            tail.trimTab.setAngle(controls.elevatorTrim * 14 * DEGREES);
            const extension = state.flapAngle / 30;
            wing.flaps.forEach((flap, i) => {
                flap.setAngle(state.flapAngle * DEGREES);
                flap.group.position.copy(flapHomes[i]);
                flap.group.position.z += 0.17 * Math.sqrt(Math.max(0, extension));
                flap.group.position.y -= 0.055 * extension;
            });
            gear.update(state, controls);
            propeller.update(state);
            lights.update(state, controls);
            // Depth writes of the fading blades are reapplied by the propeller every frame.
            if (hidden) materials.blade.depthWrite = materials.bladeTip.depthWrite = false;
        },
        setMode(mode) {
            hidden = mode === "shadowOnly";
            for (const material of used) {
                material.colorWrite = !hidden;
                material.depthWrite = !hidden && depthWrites.get(material)!;
            }
            cabin.visible = mode === "full";
            wing.centre.visible = mode !== "fromInside";
            materials.glass.opacity = mode === "fromInside" ? 0.04 : glassOpacity;
        },
    };
}
