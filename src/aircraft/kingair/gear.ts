// Retractable tricycle gear: dual main wheels into the nacelles, nose wheel aft into the nose.
import {
    BoxGeometry,
    BufferGeometry,
    CylinderGeometry,
    Group,
    Mesh,
    TorusGeometry,
    Vector3,
} from "three";
import type { AircraftState, ControlInputs } from "../../core/types.ts";
import { rod } from "../exterior/geometry.ts";
import { ENGINE_X } from "./engines.ts";
import { merge, tint, type Materials } from "./paint.ts";

const GROUND_Y = -1.85;
/** Strut compression at which the wheels sit at the nominal static height. */
const STATIC_COMPRESSION = 0.13;
const TYRE = 0x141516;
const HUB = 0xaeb4ba;
const STRUT = 0xc4c8cc;

function wheel(radius: number, width: number, offset: number): BufferGeometry[] {
    const tube = width / 2;
    const tyre = new TorusGeometry(radius - tube, tube, 10, 24).rotateY(Math.PI / 2);
    const hub = new CylinderGeometry(radius * 0.52, radius * 0.52, width * 0.86, 14).rotateZ(
        Math.PI / 2
    );
    const mark = new BoxGeometry(width * 0.9, radius * 0.75, 0.035);
    return [tint(tyre, TYRE), tint(hub, HUB), tint(mark, 0x5c6268)].map((part) =>
        part.translate(offset, 0, 0)
    );
}

interface LegShape {
    pivot: Vector3;
    axle: Vector3;
    radius: number;
    width: number;
    /** Lateral wheel offsets on the axle. */
    wheels: number[];
    /** Rotation about x when fully retracted. */
    retracted: number;
}

function leg(shape: LegShape, materials: Materials) {
    const root = new Group();
    root.position.copy(shape.pivot);
    const axle = shape.axle.clone().sub(shape.pivot);
    const middle = axle.clone().multiplyScalar(0.62);
    const half = Math.max(...shape.wheels.map(Math.abs), 0.1);
    const upper = [
        tint(rod(new Vector3(), middle, 0.075, 10), STRUT),
        tint(rod(new Vector3(0, -0.05, -axle.y * 0.25), middle, 0.03), STRUT),
        // Door panel that hangs beside the leg.
        tint(
            new BoxGeometry(0.02, 0.5, 0.34).translate(-half - 0.1, -0.35, axle.z * 0.3),
            0xdfe2e0
        ),
    ];
    const fixed = new Mesh(merge(upper), materials.paint);
    const sliding = new Group();
    const piston = [
        tint(rod(middle.clone().multiplyScalar(0.85), axle, 0.045, 10), HUB),
        tint(
            rod(new Vector3(-half, axle.y, axle.z), new Vector3(half, axle.y, axle.z), 0.035),
            STRUT
        ),
    ];
    const rolling = new Mesh(
        merge(shape.wheels.flatMap((offset) => wheel(shape.radius, shape.width, offset))),
        materials.paint
    );
    rolling.position.copy(axle);
    sliding.add(new Mesh(merge(piston), materials.paint), rolling);
    root.add(fixed, sliding);
    root.traverse((object) => (object.castShadow = true));
    return { root, sliding, rolling, retracted: shape.retracted };
}

export function buildGear(materials: Materials) {
    const nose = leg(
        {
            pivot: new Vector3(0, -0.45, -4.6),
            axle: new Vector3(0, GROUND_Y + 0.24, -4.5),
            radius: 0.24,
            width: 0.16,
            wheels: [0],
            retracted: -Math.PI / 2,
        },
        materials
    );
    const mains = [-1, 1].map((side) =>
        leg(
            {
                pivot: new Vector3(side * ENGINE_X, -0.35, 0.7),
                axle: new Vector3(side * 2.615, GROUND_Y + 0.28, 0.46),
                radius: 0.28,
                width: 0.17,
                wheels: [-0.13, 0.13],
                retracted: Math.PI * 0.47,
            },
            materials
        )
    );
    const legs = [nose, ...mains];
    const group = new Group();
    group.add(...legs.map((part) => part.root));

    return {
        group,
        update(state: AircraftState, controls: ControlInputs) {
            for (let i = 0; i < legs.length; i++) {
                const { root, sliding, rolling, retracted } = legs[i];
                const wheelState = state.wheels[i];
                const travel = wheelState.compression - STATIC_COMPRESSION;
                sliding.position.y = Math.min(0.14, Math.max(-0.1, travel)) * state.gearPosition;
                rolling.rotation.x = -wheelState.spinAngle;
                root.rotation.x = retracted * (1 - state.gearPosition);
                root.visible = state.gearPosition > 0.02;
            }
            nose.sliding.rotation.y = 0;
            nose.rolling.rotation.y = -controls.rudder * 0.2 * state.gearPosition;
            nose.rolling.rotation.order = "YXZ";
        },
    };
}
