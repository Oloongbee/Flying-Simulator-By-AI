// Exterior airframe of the ASK 21 two-seat glider, fully procedural.
import { Group, Mesh, type Material } from "three";
import type { AircraftExterior, AircraftState, ControlInputs } from "../../core/types";
import { buildBody, buildUndercarriage, buildYawString } from "./exterior-body";
import { buildTail } from "./exterior-tail";
import { buildWing } from "./exterior-wing";
import { createMaterials } from "./materials";

const DEGREES = Math.PI / 180;
/** Tip deflection in metres: sagging on the ground, then growing with the load factor. */
const SAG = -0.42;
const AT_ONE_G = 0.16;
const PER_G = 0.34;
/** Indicated knots at which the wing carries the whole weight during a ground run. */
const FLYING_SPEED = 36;

export function createExterior(): AircraftExterior {
    const materials = createMaterials();
    const body = buildBody(materials);
    const wing = buildWing(materials);
    const tail = buildTail(materials);
    const gear = buildUndercarriage(materials);
    const yawString = buildYawString(materials.red);
    body.pod.add(yawString.group);

    const group = new Group();
    group.add(body.pod, body.rear, wing.group, tail.group, gear.group);

    const used = new Set<Material>();
    group.traverse((object) => {
        if (object instanceof Mesh) used.add(object.material);
    });
    const depthWrites = new Map([...used].map((material) => [material, material.depthWrite]));
    /** Null until the first frame, which takes its shape at once. */
    let tip: number | null = null;

    return {
        group,
        update(state: AircraftState, controls: ControlInputs, delta: number) {
            const [left, right] = wing.ailerons;
            const aileron = controls.aileron;
            right.setAngle(-aileron * (aileron > 0 ? 25 : 14) * DEGREES);
            left.setAngle(aileron * (aileron < 0 ? 25 : 14) * DEGREES);
            tail.elevator.setAngle(state.surfaces.elevator);
            tail.rudder.setAngle(-state.surfaces.rudder);

            const lift = state.onGround
                ? Math.min(1, (state.indicatedAirspeed / FLYING_SPEED) ** 2)
                : 1;
            const loaded = AT_ONE_G + PER_G * (state.loadFactor - 1);
            const target = SAG + (loaded - SAG) * lift;
            const clamped = Math.max(SAG, Math.min(1.3, target));
            tip = tip === null ? clamped : tip + (clamped - tip) * (1 - Math.exp(-delta / 0.12));
            wing.shape(tip, state.spoilerPosition);

            gear.wheels[0].rotation.x = -state.wheels[0].spinAngle;
            gear.wheels[1].rotation.x = -state.wheels[1].spinAngle;
            yawString.update(state.sideslip, state.indicatedAirspeed, state.time);
        },
        setMode(mode) {
            const hidden = mode === "shadowOnly";
            for (const material of used) {
                material.colorWrite = !hidden;
                material.depthWrite = !hidden && depthWrites.get(material)!;
            }
            // The cockpit brings its own nose, canopy and belly wheels are out of sight.
            body.pod.visible = mode !== "fromInside";
            gear.group.visible = mode !== "fromInside";
        },
    };
}
