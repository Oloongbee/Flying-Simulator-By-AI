/** Retractable tricycle gear with doors; legs fold into the fuselage. */
import { CylinderGeometry, Quaternion, TorusGeometry, Vector3, type Bone } from "three";
import { loft, rod } from "../exterior/geometry";
import type { AircraftState } from "../../core/types";
import type { Rig } from "../airliner/rig";
import { LIGHT, type Materials } from "./paint";

/** Strut compression the geometry is drawn at. */
const STATIC = 0.08;

interface Leg {
    wheel: 0 | 1 | 2;
    pivot: Vector3;
    axle: Vector3;
    radius: number;
    /** Axle relative to the pivot when stowed. */
    stowed: Vector3;
}

const LEGS: Leg[] = [
    {
        wheel: 0,
        pivot: new Vector3(0, -0.95, -3.0),
        axle: new Vector3(0, -1.7, -3.0),
        radius: 0.25,
        stowed: new Vector3(0, 0.15, 0.73),
    },
    ...([-1, 1] as const).map((side): Leg => ({
        wheel: side < 0 ? 1 : 2,
        pivot: new Vector3(side * 0.6, -0.6, 0.65),
        axle: new Vector3(side * 1.18, -1.6, 0.65),
        radius: 0.35,
        stowed: new Vector3(side * -0.1, 0.22, -1.13),
    })),
];

export function buildGear(rig: Rig, materials: Materials) {
    const { paint, dark, metal } = materials;
    const legs = LEGS.map((leg) => {
        const { pivot, axle, radius } = leg;
        const bone = rig.bone(pivot);
        const slider = rig.bone(axle, bone);
        const wheel = rig.bone(axle, slider);
        const inward = Math.sign(axle.x);
        const hub = axle.clone().add(new Vector3(-inward * 0.14, 0, 0));
        const knee = pivot.clone().lerp(hub, 0.62);
        rig.add(rod(pivot, knee, 0.065), metal, bone);
        rig.add(rod(knee, hub, 0.045), metal, slider);
        rig.add(rod(hub, axle, 0.04), metal, slider);
        rig.add(rod(pivot.clone().add(new Vector3(0, 0, 0.45)), knee, 0.03, 6), metal, bone);
        const tyre = new TorusGeometry(radius * 0.7, radius * 0.3, 10, 24).rotateY(Math.PI / 2);
        rig.add(tyre.translate(axle.x, axle.y, axle.z), dark, wheel);
        const rim = new CylinderGeometry(radius * 0.48, radius * 0.48, radius * 0.45, 14);
        rig.add(rim.rotateZ(Math.PI / 2).translate(axle.x, axle.y, axle.z), metal, wheel);
        rig.add(
            rod(
                axle.clone().add(new Vector3(0, -radius * 0.35, 0)),
                axle.clone().add(new Vector3(0, radius * 0.35, 0)),
                0.025,
                6
            ).translate(inward >= 0 ? 0.09 : -0.09, 0, 0),
            dark,
            wheel
        );
        const down = axle.clone().sub(pivot);
        const fold = new Quaternion().setFromUnitVectors(
            down.clone().normalize(),
            leg.stowed.clone().normalize()
        );
        return { leg, bone, slider, wheel, fold, home: slider.position.clone(), down };
    });

    // Doors: thin plates hinged along a lengthwise line, hanging open while the gear is out.
    const doors: { bone: Bone; angle: number }[] = [];
    const door = (
        x: number,
        y: number,
        from: number,
        to: number,
        width: number,
        towards: number
    ) => {
        const bone = rig.bone(new Vector3(x, y, (from + to) / 2));
        const plate = loft(
            [0, 0.02].map((drop) =>
                [
                    [0, from],
                    [width, from],
                    [width, to],
                    [0, to],
                    [0, from],
                ].map(([across, z]) => new Vector3(x + towards * across, y - drop, z))
            )
        );
        rig.add(plate, paint, bone, { colour: LIGHT });
        doors.push({ bone, angle: -towards * 1.5 });
    };
    door(-0.3, -1.13, -2.75, -2.0, 0.28, 1);
    door(0.3, -1.13, -2.75, -2.0, 0.28, -1);
    for (const side of [-1, 1]) door(side * 0.62, -0.84, -0.6, 0.95, 0.45, -side);

    const turned = new Quaternion();
    let out = 1;
    return (state: AircraftState) => {
        const position = state.gearPosition;
        if (position !== out) out = position;
        const open = Math.min(1, position * 3);
        for (const { bone, angle } of doors) {
            bone.rotation.z = angle * open;
            bone.visible = true;
        }
        for (const part of legs) {
            const wheel = state.wheels[part.leg.wheel];
            turned.identity();
            part.bone.quaternion.copy(part.fold).slerp(turned, position);
            // Fully stowed legs vanish inside the body.
            part.bone.scale.setScalar(
                position < 0.02 ? 0.001 : 0.55 + 0.45 * Math.min(1, position * 2.5)
            );
            const travel = position > 0.99 ? wheel.compression - STATIC : -STATIC;
            part.slider.position.y = part.home.y + Math.max(-0.12, Math.min(0.2, travel));
            part.wheel.rotation.x = -wheel.spinAngle;
        }
    };
}
