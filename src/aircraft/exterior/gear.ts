// Fixed tricycle gear: spring steel main legs, steerable oleo nose leg, wheels and pants.
import {
    CylinderGeometry,
    Group,
    Mesh,
    SphereGeometry,
    TorusGeometry,
    Vector3,
    BoxGeometry,
    type BufferGeometry,
} from "three";
import type { AircraftState, ControlInputs } from "../../core/types.ts";
import { fairedBar, mergedMesh, rod } from "./geometry.ts";
import type { Materials } from "./materials.ts";

/** Strut compression at which the wheels sit at the nominal static height. */
const STATIC_COMPRESSION = [0.067, 0.076, 0.076];
const GROUND_Y = -1.3;
const MAIN_RADIUS = 0.2;
const NOSE_RADIUS = 0.17;

function wheel(radius: number, width: number, materials: Materials): Group {
    const tube = width / 2;
    const tyre = new TorusGeometry(radius - tube, tube, 10, 24).rotateY(Math.PI / 2);
    const hub = new CylinderGeometry(radius * 0.5, radius * 0.5, width * 0.85, 14).rotateZ(
        Math.PI / 2
    );
    const marks = [0, 1].map((i) =>
        new BoxGeometry(width * 0.9, radius * 0.8, 0.025).rotateX((i * Math.PI) / 2)
    );
    const group = new Group();
    group.add(mergedMesh([tyre], materials.dark), mergedMesh([hub, ...marks], materials.metal));
    return group;
}

/** Teardrop fairing over the upper half of a wheel, centred on the axle. */
function pant(radius: number, width: number): BufferGeometry {
    const geometry = new SphereGeometry(1, 24, 16).rotateX(Math.PI / 2);
    const position = geometry.getAttribute("position");
    for (let i = 0; i < position.count; i++) {
        const z = position.getZ(i);
        const taper = z > 0 ? 1 - 0.45 * z * z : 1;
        const y = position.getY(i) * radius * 1.25 * taper;
        position.setXYZ(
            i,
            position.getX(i) * width * taper,
            Math.max(y, -radius * 0.3) + radius * 0.12,
            z * radius * (z > 0 ? 2.3 : 1.55)
        );
    }
    geometry.computeVertexNormals();
    return geometry;
}

export interface Gear {
    group: Group;
    update(state: AircraftState, controls: ControlInputs): void;
}

export function buildGear(materials: Materials): Gear {
    const group = new Group();
    const mains = [-1, 1].map((side) => {
        const root = new Vector3(side * 0.36, -0.6, 0.3);
        const axle = new Vector3(side * 1.27, GROUND_Y + MAIN_RADIUS, 0.27);
        const pivot = new Group();
        pivot.position.copy(root);
        const local = axle.clone().sub(root);
        const inner = local.clone().add(new Vector3(-side * 0.13, 0.01, 0));
        pivot.add(
            mergedMesh(
                [
                    fairedBar(new Vector3(), inner, 0.14, 0.05),
                    rod(inner, local, 0.025),
                    // Boarding step.
                    rod(
                        local.clone().multiplyScalar(0.42),
                        new Vector3(side * 0.4, -0.2, -0.16),
                        0.014
                    ),
                    new BoxGeometry(0.16, 0.02, 0.12).translate(side * 0.4, -0.2, -0.16),
                ],
                materials.skin
            )
        );
        const tyre = wheel(MAIN_RADIUS, 0.15, materials);
        tyre.position.copy(local);
        const fairing = mergedMesh([pant(MAIN_RADIUS, 0.125)], materials.skin);
        fairing.position.copy(local);
        pivot.add(tyre, fairing);
        group.add(pivot);
        return { pivot, tyre, side, span: Math.abs(local.x) };
    });

    const noseZ = -1.36;
    const axleY = GROUND_Y + NOSE_RADIUS;
    const upper = mergedMesh(
        [rod(new Vector3(0, -0.45, noseZ + 0.03), new Vector3(0, -0.82, noseZ), 0.048, 12)],
        materials.skin
    );
    const steering = new Group();
    steering.position.set(0, 0, noseZ);
    const sliding = new Group();
    const piston: BufferGeometry[] = [
        rod(new Vector3(0, -0.62, 0), new Vector3(0, -0.93, 0), 0.028, 10),
    ];
    for (const side of [-1, 1]) {
        piston.push(rod(new Vector3(0, -0.93, 0), new Vector3(side * 0.085, axleY, 0), 0.02, 8));
    }
    piston.push(rod(new Vector3(-0.09, axleY, 0), new Vector3(0.09, axleY, 0), 0.014));
    const noseWheel = wheel(NOSE_RADIUS, 0.12, materials);
    noseWheel.position.y = axleY;
    const nosePant = mergedMesh([pant(NOSE_RADIUS, 0.115)], materials.skin);
    nosePant.position.y = axleY;
    sliding.add(mergedMesh(piston, materials.metal), noseWheel, nosePant);
    const links = [0, 1].map(() => {
        const link = new Mesh(new BoxGeometry(0.035, 0.018, 1), materials.metal);
        link.castShadow = true;
        steering.add(link);
        return link;
    });
    steering.add(sliding);
    group.add(upper, steering);

    const placeLink = (link: Mesh, from: Vector3, to: Vector3) => {
        link.position.copy(from).add(to).multiplyScalar(0.5);
        link.scale.z = from.distanceTo(to);
        link.quaternion.setFromUnitVectors(new Vector3(0, 0, 1), to.clone().sub(from).normalize());
    };
    const collar = new Vector3(0, -0.77, 0.045);

    const travel = (state: AircraftState, index: number) => {
        const offset = state.wheels[index].compression - STATIC_COMPRESSION[index];
        return Math.min(0.12, Math.max(-0.08, offset));
    };
    return {
        group,
        update(state, controls) {
            mains.forEach((main, i) => {
                main.pivot.rotation.z = (main.side * travel(state, i + 1)) / main.span;
                main.tyre.rotation.x = -state.wheels[i + 1].spinAngle;
            });
            const lift = travel(state, 0);
            sliding.position.y = lift;
            noseWheel.rotation.x = -state.wheels[0].spinAngle;
            steering.rotation.y = -controls.rudder * ((10 * Math.PI) / 180);
            const foot = new Vector3(0, -0.95 + lift, 0.035);
            const knee = new Vector3(0, (collar.y + foot.y) / 2, 0.17 - lift * 0.3);
            placeLink(links[0], collar, knee);
            placeLink(links[1], knee, foot);
        },
    };
}
