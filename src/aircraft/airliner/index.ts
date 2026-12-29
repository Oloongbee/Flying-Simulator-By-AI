// Shared procedural airliner: assembles the parts and animates them from the aircraft state.
import { Vector3, type Material } from "three";
import type { AircraftExterior, AircraftState, ControlInputs } from "../../core/types.ts";
import { buildBody } from "./body.ts";
import { buildEngines } from "./engines.ts";
import { buildGear } from "./gear.ts";
import { buildLights } from "./lights.ts";
import { finTexture, fuselageTexture } from "./livery.ts";
import { createMaterials } from "./materials.ts";
import { Rig } from "./rig.ts";
import { buildAirframe, turn } from "./wings.ts";
import type { AirlinerConfig } from "./types.ts";

const DEGREES = Math.PI / 180;

export function buildAirliner(config: AirlinerConfig): AircraftExterior {
    const { root, tip, fillet } = config.fin;
    const [from, to] = [root[1] - fillet, tip[1] + tip[2]];
    const [low, high] = [root[0] - 0.6, tip[0]];
    const materials = createMaterials(
        fuselageTexture(config),
        finTexture(config, from, to, low, high)
    );
    const rig = new Rig();
    buildBody(rig, materials, config);
    const frame = buildAirframe(rig, materials, config, (point) => [
        (point.z - from) / (to - from),
        (point.y - low) / (high - low),
    ]);
    const engines = buildEngines(rig, materials, config);
    const updateGear = buildGear(rig, materials, config);
    const lights = buildLights(config);
    config.details?.(rig, materials);
    const { group, nose } = rig.build();
    group.add(lights.group);

    const all: Material[] = [...Object.values(materials), ...lights.materials];
    const depthWrites = all.map((material) => material.depthWrite);
    const slatShift = new Vector3();
    let fanAngle = 0;

    return {
        group,
        update(state: AircraftState, controls: ControlInputs, delta: number) {
            const { aileron } = controls;
            const flap = state.flapAngle;
            const extension = Math.min(1, flap / config.flapRange.full);
            const slatOut = Math.min(1, flap / config.flapRange.first);
            for (const part of frame.flaps) {
                const travel = Math.sqrt(extension) * part.chord;
                turn(part, flap * DEGREES);
                part.bone.position.copy(part.home);
                part.bone.position.z += travel * 0.5;
                part.bone.position.y -= travel * 0.12;
            }
            for (const part of frame.slats) {
                turn(part, -slatOut * 20 * DEGREES);
                slatShift.set(0, -0.12, -0.36).multiplyScalar(slatOut * (config.halo / 2));
                part.bone.position.copy(part.home).add(slatShift);
            }
            // Right stick: left aileron goes down, right aileron up.
            for (const part of frame.ailerons) turn(part, -part.side * aileron * 20 * DEGREES);
            for (const part of frame.spoilers) {
                const roll = Math.max(0, part.side * aileron - 0.1);
                turn(part, -Math.max(state.spoilerPosition * 50, roll * 30) * DEGREES);
            }
            for (const part of frame.elevators) turn(part, state.surfaces.elevator);
            turn(frame.rudder, -state.surfaces.rudder);
            frame.stabiliser.rotation.x = -controls.elevatorTrim * 7 * DEGREES;

            let spool = 0;
            for (const engine of engines) {
                const current = state.engines[engine.index] ?? state.engine;
                engine.cowl.position.z = engine.cowlHome + engine.travel * current.reverser;
                spool += current.lowSpool / engines.length;
            }
            // Shown rotation is slowed down; the blur disc takes over at speed.
            fanAngle = (fanAngle + spool * 0.3 * delta) % (Math.PI * 2);
            for (const engine of engines) {
                engine.fan.rotation.z = fanAngle + engine.index;
            }
            materials.blur.opacity = 0.55 * Math.min(1, Math.max(0, (spool - 18) / 50));

            updateGear(state, controls);
            lights.update(state, controls);
        },
        setMode(mode) {
            const hidden = mode === "shadowOnly";
            all.forEach((material, i) => {
                material.colorWrite = !hidden;
                material.depthWrite = !hidden && depthWrites[i];
            });
            const inside = mode === "fromInside";
            nose.visible = !inside;
            // The fin root reaches below the cabin ceiling and is never in view from inside.
            materials.fin.visible = !inside;
            lights.setInside(inside);
        },
    };
}
