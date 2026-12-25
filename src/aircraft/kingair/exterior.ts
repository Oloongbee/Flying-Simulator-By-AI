// Exterior airframe of the King Air 350, fully procedural (body frame, origin at the CG).
import { Group, Mesh, Sprite, type Material } from "three";
import type { AircraftExterior, AircraftState, ControlInputs } from "../../core/types.ts";
import { buildEngines } from "./engines.ts";
import { buildFuselage } from "./fuselage.ts";
import { buildGear } from "./gear.ts";
import { buildLights } from "./lights.ts";
import { createMaterials } from "./paint.ts";
import { buildSurfaces } from "./surfaces.ts";

const DEGREES = Math.PI / 180;

export function createExterior(): AircraftExterior {
    const materials = createMaterials();
    const fuselage = buildFuselage(materials);
    const surfaces = buildSurfaces(materials);
    const engines = buildEngines(materials);
    const gear = buildGear(materials);
    const lights = buildLights();

    const group = new Group();
    group.add(
        fuselage.front,
        fuselage.rear,
        surfaces.group,
        engines.group,
        gear.group,
        lights.group
    );

    const used = new Set<Material>();
    group.traverse((object) => {
        if (object instanceof Mesh || object instanceof Sprite) used.add(object.material);
    });
    const depthWrites = new Map([...used].map((material) => [material, material.depthWrite]));
    let hidden = false;
    const flapHomes = surfaces.flaps.map((flap) => flap.group.position.clone());

    return {
        group,
        update(state: AircraftState, controls: ControlInputs) {
            const [left, right] = surfaces.ailerons;
            const aileron = controls.aileron;
            // Differential: the up-going aileron travels further.
            right.setAngle(-aileron * (aileron > 0 ? 20 : 15) * DEGREES);
            left.setAngle(aileron * (aileron < 0 ? 20 : 15) * DEGREES);
            for (let i = 0; i < 2; i++) {
                surfaces.elevators[i].setAngle(state.surfaces.elevator);
                const flap = surfaces.flaps[i];
                flap.setAngle(state.flapAngle * DEGREES);
                const extension = Math.max(0, state.flapAngle / 35);
                flap.group.position.copy(flapHomes[i]);
                flap.group.position.z += 0.2 * Math.sqrt(extension);
                flap.group.position.y -= 0.05 * extension;
            }
            surfaces.rudder.setAngle(-state.surfaces.rudder);
            engines.update(state);
            gear.update(state, controls);
            lights.update(state, controls);
            // The propellers set their own depth writes every frame.
            if (hidden) {
                for (const blade of engines.bladeMaterials) blade.depthWrite = false;
            }
        },
        setMode(mode) {
            hidden = mode === "shadowOnly";
            for (const material of used) {
                material.colorWrite = !hidden;
                material.depthWrite = !hidden && depthWrites.get(material)!;
            }
            fuselage.front.visible = mode !== "fromInside";
        },
    };
}
