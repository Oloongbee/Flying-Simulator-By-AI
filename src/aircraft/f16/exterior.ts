/** F-16C airframe: assembles the parts and animates them from the aircraft state. */
import { PlaneGeometry, type Material } from "three";
import type { AircraftExterior, AircraftState, ControlInputs } from "../../core/types";
import { Rig } from "../airliner/rig";
import { buildAirframe } from "./airframe";
import { buildGear } from "./gear";
import { buildLights } from "./lights";
import { buildFlame, buildNozzle } from "./nozzle";
import { createMaterials } from "./paint";
import { buildPilot } from "./pilot";
import { buildSurfaces, type Control } from "./surfaces";

const DEGREES = Math.PI / 180;

const turn = (control: Control, angle: number) =>
    control.bone.quaternion.setFromAxisAngle(control.axis, angle);

export function createExterior(): AircraftExterior {
    const materials = createMaterials();
    const rig = new Rig();
    buildAirframe(rig, materials);
    const surfaces = buildSurfaces(rig, materials);
    buildPilot(rig, materials);
    const setNozzle = buildNozzle(rig, materials);
    const updateGear = buildGear(rig, materials);
    for (const side of [-1, 1]) {
        const plate = new PlaneGeometry(1.15, 0.43)
            .rotateY((side * Math.PI) / 2)
            .translate(side * 0.07, 1.62, 4.15);
        rig.add(plate, materials.number);
    }
    const flame = buildFlame();
    const lights = buildLights();
    const { group, nose } = rig.build();
    group.name = "f16";
    group.add(flame.group, lights.group);

    const all: Material[] = [...Object.values(materials), ...lights.materials, ...flame.materials];
    const depthWrites = all.map((material) => material.depthWrite);
    let opening = 0.6;
    let leading = 0;

    return {
        group,
        update(state: AircraftState, controls: ControlInputs, delta: number) {
            const { aileron } = controls;
            const gearOut = state.gearPosition;
            const quick = Math.min(1, delta * 5);
            // Flaperons droop with the gear down and work differentially for roll.
            for (const part of surfaces.flaperons) {
                turn(part, (gearOut * 18 - part.side * aileron * 20) * DEGREES);
            }
            // Leading edge flaps follow the angle of attack; they sit up on the ground.
            const wanted = state.onGround
                ? -2
                : Math.max(0, Math.min(25, (state.angleOfAttack ?? 0) * 1.4));
            leading += (wanted - leading) * quick;
            for (const part of surfaces.leadingFlaps) turn(part, -leading * DEGREES);
            const pitch = state.surfaces.elevator;
            for (const part of surfaces.stabilators) {
                turn(part, pitch - part.side * aileron * 8 * DEGREES);
            }
            turn(surfaces.rudder, -state.surfaces.rudder);
            // `side` of a brake half is -1 below and +1 above; negative about x lifts the aft edge.
            for (const part of surfaces.brakes) {
                turn(part, -part.side * state.spoilerPosition * 45 * DEGREES);
            }
            const afterburner = controls.throttle > 0.85 && state.engine.running;
            const open = !state.engine.running || afterburner ? 1 : 1 - controls.throttle * 1.6;
            opening += (Math.max(0, Math.min(1, open)) - opening) * Math.min(1, delta * 3);
            // Pages that render a single frame show the final position.
            if (delta > 0.5) opening = Math.max(0, Math.min(1, open));
            setNozzle(opening);
            updateGear(state);
            flame.update(state, controls, delta);
            lights.update(state, controls);
        },
        setMode(mode) {
            const hidden = mode === "shadowOnly";
            all.forEach((material, i) => {
                material.colorWrite = !hidden;
                material.depthWrite = !hidden && depthWrites[i];
            });
            nose.visible = mode !== "fromInside";
            lights.group.visible = mode !== "shadowOnly";
        },
    };
}
