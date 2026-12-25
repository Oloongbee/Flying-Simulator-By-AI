// Retractable landing gear: oleo legs, wheels and bay doors, all driven as bones.
import { BoxGeometry, CylinderGeometry, Vector3, type Bone } from "three";
import { rod } from "../exterior/geometry.ts";
import type { AircraftState, ControlInputs } from "../../core/types.ts";
import type { Materials } from "./materials.ts";
import type { Rig } from "./rig.ts";
import type { AirlinerConfig, GearLegSpec } from "./types.ts";

const STRUT = 0xc9ced3;
const CHROME = 0xe6e9ec;
const TYRE = 0x17181a;
const HUB = 0x8d949b;

interface Leg {
    spec: GearLegSpec;
    pivot: Bone;
    slider: Bone;
    sliderHome: number;
    wheels: Bone[];
}

interface Door {
    bone: Bone;
    open: number;
    nose: boolean;
}

export function buildGear(rig: Rig, materials: Materials, config: AirlinerConfig) {
    const { gear } = config;
    const doors: Door[] = [];
    const add = (geometry: Parameters<Rig["add"]>[0], colour: number, bone: Bone) =>
        rig.add(geometry, materials.parts, bone, { colour });

    const legs = gear.legs.map((spec): Leg => {
        const { pivot: top, axle, axles } = spec;
        const nose = spec.wheel === 0;
        const radius = nose ? gear.noseWheelRadius : gear.wheelRadius;
        const thick = radius * 0.22;
        const pivot = rig.bone(top);
        const knee = top.clone().lerp(axle, 0.58);
        add(rod(top, knee, thick, 12), STRUT, pivot);
        // Drag or side brace running up to the structure.
        const brace =
            spec.retract.axis === "roll"
                ? new Vector3(top.x - Math.sign(top.x) * 1.1, top.y - 0.1, top.z)
                : new Vector3(top.x, top.y, top.z + 1.1);
        add(rod(knee, brace, thick * 0.4), STRUT, pivot);
        const slider = rig.bone(axle, pivot);
        add(rod(knee.clone().add(new Vector3(0, 0.2, 0)), axle, thick * 0.65, 10), CHROME, slider);
        const spread = Math.max(...axles) - Math.min(...axles);
        if (spread > 0) {
            const ahead = axle.clone().add(new Vector3(0, 0, Math.min(...axles)));
            const behind = axle.clone().add(new Vector3(0, 0, Math.max(...axles)));
            add(rod(ahead, behind, thick * 0.6), STRUT, slider);
        }
        const wheels = axles.map((offset) => {
            const centre = axle.clone().add(new Vector3(0, 0, offset));
            const side = new Vector3(gear.halfTrack, 0, 0);
            add(
                rod(centre.clone().sub(side), centre.clone().add(side), thick * 0.4),
                STRUT,
                slider
            );
            const wheel = rig.bone(centre, slider);
            for (const x of [-gear.halfTrack, gear.halfTrack]) {
                const half = gear.tyreWidth / 2;
                const cylinder = (r: number, width: number, sides = 20) =>
                    new CylinderGeometry(r, r, width, sides)
                        .rotateZ(Math.PI / 2)
                        .translate(centre.x + x, centre.y, centre.z);
                add(cylinder(radius, half * 1.3), TYRE, wheel);
                add(cylinder(radius * 0.9, half * 2), TYRE, wheel);
                add(cylinder(radius * 0.5, half * 2.08, 10), HUB, wheel);
                const spoke = new BoxGeometry(half * 2.12, radius * 0.75, radius * 0.1);
                add(spoke.translate(centre.x + x, centre.y, centre.z), STRUT, wheel);
            }
            return wheel;
        });

        // Door carried by the strut.
        const outward = spec.retract.axis === "roll" ? Math.sign(top.x) : 0;
        if (outward !== 0) {
            const height = (top.y - axle.y) * 0.55;
            const panel = new BoxGeometry(0.05, height, radius * 2.2).translate(
                top.x + outward * thick * 2,
                top.y - height / 2 - 0.15,
                top.z
            );
            rig.add(panel, materials.white, pivot);
        }
        // Bay doors hinged along the belly.
        const bayLength = radius * 2.6 + spread;
        const width = nose ? gear.halfTrack + gear.tyreWidth : radius * 1.5;
        const keel = stowedKeel(config, spec);
        for (const side of nose ? [-1, 1] : [1]) {
            const sign = nose ? side : Math.sign(top.x);
            const hingeX = nose ? sign * width : sign * (Math.abs(top.x) * 0.45 + 0.3);
            const hingePoint = new Vector3(hingeX, keel, axle.z);
            const bone = rig.bone(hingePoint);
            const panel = new BoxGeometry(width, 0.05, bayLength).translate(
                hingeX - (sign * width) / 2,
                keel,
                axle.z
            );
            rig.add(panel, materials.white, bone);
            doors.push({ bone, open: sign * 1.5, nose });
        }
        return { spec, pivot, slider, sliderHome: slider.position.y, wheels };
    });

    return (state: AircraftState, controls: ControlInputs) => {
        const down = Math.min(1, Math.max(0, state.gearPosition));
        const stowed = 1 - down;
        for (const leg of legs) {
            const { spec, pivot, slider } = leg;
            const wheel = state.wheels[spec.wheel];
            // The leg swings inside the middle of the travel, between door openings.
            const swing = Math.min(1, Math.max(0, stowed * 1.25 - 0.1));
            const angle = swing * spec.retract.angle;
            if (spec.retract.axis === "roll") pivot.rotation.z = angle;
            else pivot.rotation.x = angle;
            pivot.scale.setScalar(down < 0.02 ? 0 : 1);
            const squash = (wheel.compression - gear.staticCompression) * down;
            slider.position.y = leg.sliderHome + Math.min(0.22, Math.max(-0.2, squash));
            if (spec.wheel === 0) slider.rotation.y = -controls.rudder * 0.2 * down;
            for (const bone of leg.wheels) bone.rotation.x = -wheel.spinAngle;
        }
        for (const door of doors) {
            const open = door.nose ? down * 8 : Math.min(down, stowed) * 8;
            door.bone.rotation.z = door.open * Math.min(1, open);
            // Closed doors lie flush in the skin, so they are not drawn at all.
            door.bone.scale.setScalar(open > 0 ? 1 : 0);
        }
    };
}

/** Height of the belly skin where a bay door sits. */
function stowedKeel(config: AirlinerConfig, spec: GearLegSpec): number {
    if (spec.wheel === 0) {
        const station = config.fuselage.find((s) => s[0] >= spec.axle.z)!;
        return station[3] + 0.02;
    }
    return config.bellyFairing.bottom + 0.06;
}
