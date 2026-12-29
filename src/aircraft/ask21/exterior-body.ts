// Fuselage, canopy, occupants, undercarriage and yaw string.
import {
    CapsuleGeometry,
    CylinderGeometry,
    Group,
    Mesh,
    SphereGeometry,
    TorusGeometry,
    Vector3,
    type BufferGeometry,
    type Material,
} from "three";
import { loft, mergedMesh, rod } from "../exterior/geometry.ts";
import { liveryUv, type Materials } from "./materials.ts";
import {
    BOOM_END,
    CANOPY_FRONT,
    CANOPY_REAR,
    NOSE_Z,
    sectionPoint,
    shell,
    stations,
} from "./profile.ts";

const HALF = Math.PI / 2;

/** Thin rod following a line on the fuselage surface. */
export function seam(points: Vector3[], radius: number): BufferGeometry[] {
    return points.slice(1).map((point, i) => rod(points[i], point, radius, 6));
}

/** Painted shell: the lower half everywhere, the upper half where there is no canopy. */
function painted(from: number, to: number, roof: boolean): BufferGeometry[] {
    const zs = stations(from, to);
    const parts = [
        shell(zs, -HALF, 0, liveryUv(true)),
        shell(zs, Math.PI, Math.PI * 1.5, liveryUv(false)),
    ];
    if (roof) {
        parts.push(shell(zs, 0, HALF, liveryUv(true)));
        parts.push(shell(zs, HALF, Math.PI, liveryUv(false)));
    }
    return parts;
}

export interface Body {
    /** Everything around the cockpit, hidden from the pilot's eye. */
    pod: Group;
    rear: Mesh;
}

export function buildBody(materials: Materials): Body {
    const pod = new Group();
    pod.add(
        mergedMesh(
            [...painted(NOSE_Z, CANOPY_FRONT, true), ...painted(CANOPY_FRONT, CANOPY_REAR, false)],
            materials.livery
        )
    );
    const canopyZs = stations(CANOPY_FRONT, CANOPY_REAR, 0.11);
    const glass = new Mesh(shell(canopyZs, 0, Math.PI, undefined, 1, 20), materials.glass);
    glass.renderOrder = 2;
    pod.add(glass);

    const frame: BufferGeometry[] = [];
    for (const angle of [0, Math.PI]) {
        frame.push(
            ...seam(
                canopyZs.map((z) => sectionPoint(z, angle, 1.005)),
                0.012
            )
        );
    }
    // Joint between the front and the rear canopy, and the two end arches.
    for (const z of [CANOPY_FRONT, -0.72, CANOPY_REAR]) {
        const arch = Array.from({ length: 13 }, (_, i) =>
            sectionPoint(z, (i / 12) * Math.PI, 1.005)
        );
        frame.push(...seam(arch, 0.011));
    }
    pod.add(mergedMesh(frame, materials.white));

    const seats: BufferGeometry[] = [];
    for (const z of [-0.98, 0.08]) {
        const back = new CapsuleGeometry(0.13, 0.3, 3, 10).scale(1.2, 1, 0.35);
        seats.push(back.rotateX(0.35).translate(0, -0.02, z));
    }
    // Pilot in the front seat.
    const torso = new CapsuleGeometry(0.11, 0.24, 4, 12).scale(1.35, 1, 0.8);
    const body: BufferGeometry[] = [torso.rotateX(0.25).translate(0, 0.08, -1.18)];
    for (const side of [-1, 1]) {
        const shoulder = new Vector3(side * 0.17, 0.2, -1.17);
        const elbow = new Vector3(side * 0.2, -0.02, -1.25);
        const hand = new Vector3(side * 0.03, -0.04, -1.52);
        body.push(rod(shoulder, elbow, 0.04), rod(elbow, hand, 0.032));
    }
    pod.add(mergedMesh(body, materials.cloth));
    const face = new SphereGeometry(0.095, 16, 12).scale(0.9, 1.1, 1).translate(0, 0.43, -1.23);
    pod.add(mergedMesh([face], materials.skin));
    const cap: BufferGeometry = new SphereGeometry(0.102, 16, 8, 0, Math.PI * 2, 0, HALF);
    const peak: BufferGeometry = new CylinderGeometry(0.075, 0.075, 0.008, 12).scale(1, 1, 0.8);
    pod.add(
        mergedMesh(
            [cap.translate(0, 0.46, -1.23), peak.translate(0, 0.468, -1.32)],
            materials.white
        )
    );
    pod.add(mergedMesh(seats, materials.dark));

    const rear = mergedMesh(painted(CANOPY_REAR, BOOM_END, true), materials.livery);
    return { pod, rear };
}

function wheel(radius: number, width: number, materials: Materials): Group {
    const group = new Group();
    const tyre = new TorusGeometry(radius - width / 2, width / 2, 10, 24).rotateY(HALF);
    const spokes = [0, 1, 2].map((i) =>
        new CylinderGeometry(0.012, 0.012, (radius - width) * 2, 6).rotateX((i * Math.PI) / 3)
    );
    const axle = new CylinderGeometry(0.03, 0.03, width, 10).rotateZ(HALF);
    group.add(mergedMesh([tyre], materials.dark), mergedMesh([...spokes, axle], materials.metal));
    return group;
}

/** Half open spat around the part of the wheel next to the belly. */
function fairing(z: number, y: number, radius: number, halfWidth: number): BufferGeometry[] {
    return [-1, 1].map((side) => {
        const ring = (x: number, grow: number) =>
            Array.from({ length: 13 }, (_, i) => {
                const angle = (i / 12) * Math.PI;
                return new Vector3(
                    x,
                    y + 0.02 + Math.sin(angle) * radius * grow,
                    z - Math.cos(angle) * radius * grow * 1.55
                );
            });
        return loft([ring(side * halfWidth, 1.02), ring(side * (halfWidth + 0.03), 0.85)]);
    });
}

export interface Undercarriage {
    group: Group;
    /** Nose and main wheel. */
    wheels: Group[];
}

export function buildUndercarriage(materials: Materials): Undercarriage {
    const group = new Group();
    const nose = wheel(0.14, 0.09, materials);
    nose.position.set(0, -0.61, -1.7);
    const main = wheel(0.2, 0.13, materials);
    main.position.set(0, -0.55, 0.15);
    const spats = [...fairing(-1.7, -0.61, 0.14, 0.065), ...fairing(0.15, -0.55, 0.2, 0.085)];
    const skid = [
        rod(new Vector3(0, -0.04, 4.9), new Vector3(0, -0.19, 5.1), 0.016),
        rod(new Vector3(0, -0.19, 5.1), new Vector3(0, -0.16, 5.18), 0.018),
    ];
    group.add(nose, main, mergedMesh(spats, materials.white), mergedMesh(skid, materials.dark));
    return { group, wheels: [nose, main] };
}

export interface YawString {
    group: Group;
    update(sideslip: number, airspeed: number, time: number): void;
}

/** Red wool tuft taped to the canopy, lying along its slope. */
export function buildYawString(material: Material): YawString {
    const start = sectionPoint(-2.1, HALF, 1.02);
    const end = sectionPoint(-1.99, HALF, 1.02);
    const tilt = new Group();
    tilt.position.copy(start);
    tilt.rotation.x = -Math.atan2(end.y - start.y, end.z - start.z);
    const swing = new Group();
    const length = end.distanceTo(start);
    const thread = new Mesh(
        new CylinderGeometry(0.0022, 0.003, length, 5)
            .rotateX(HALF)
            .translate(0, 0.006, length / 2),
        material
    );
    swing.add(thread);
    tilt.add(swing);
    return {
        group: tilt,
        update(sideslip, airspeed, time) {
            const flowing = Math.min(1, airspeed / 30);
            const flutter = Math.sin(time * 23) * 0.03 * flowing;
            // Wind from the right blows the tail of the string to the left, amplified as on glass.
            const angle = Math.max(-70, Math.min(70, -sideslip * 2.5)) * (Math.PI / 180);
            swing.rotation.y = angle * flowing + flutter;
        },
    };
}
