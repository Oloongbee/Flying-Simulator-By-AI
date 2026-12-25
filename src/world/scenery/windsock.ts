/** Windsock of five hinged cloth segments that swings downwind and droops in light air. */
import { CylinderGeometry, DoubleSide, Group, Mesh, MeshLambertMaterial, Vector3 } from "three";

const SEGMENTS = 5;
const LENGTH = 0.75;
/** 15 knots holds the sock horizontal. */
const FULL_WIND = 7.7;

export function createWindsock(position: Vector3) {
    const group = new Group();
    group.position.copy(position);
    const red = new MeshLambertMaterial({ color: 0xb8321f, side: DoubleSide });
    const white = new MeshLambertMaterial({ color: 0xdedbd2, side: DoubleSide });
    for (let band = 0; band < 6; band++) {
        const pole = new Mesh(new CylinderGeometry(0.09, 0.09, 1, 8), band % 2 ? white : red);
        pole.position.y = band + 0.5;
        pole.castShadow = true;
        group.add(pole);
    }
    const head = new Group();
    head.position.y = 6;
    group.add(head);
    const joints: Group[] = [];
    let parent = head;
    for (let index = 0; index < SEGMENTS; index++) {
        const joint = new Group();
        joint.position.x = index === 0 ? 0.15 : LENGTH;
        const radius = 0.46 - index * 0.055;
        const cloth = new CylinderGeometry(radius - 0.055, radius, LENGTH * 1.04, 10, 1, true);
        cloth.rotateZ(-Math.PI / 2);
        cloth.translate(LENGTH / 2, 0, 0);
        const mesh = new Mesh(cloth, index % 2 ? white : red);
        mesh.castShadow = true;
        joint.add(mesh);
        parent.add(joint);
        parent = joint;
        joints.push(joint);
    }
    let heading = 0;
    let lift = 0;

    return {
        group,
        update(wind: Vector3, time: number, delta: number): void {
            const speed = Math.hypot(wind.x, wind.z);
            const blend = 1 - Math.exp(-Math.min(delta, 0.1) * 1.8);
            if (speed > 0.3) {
                const target = Math.atan2(-wind.z, wind.x);
                const turn = Math.atan2(Math.sin(target - heading), Math.cos(target - heading));
                heading += delta > 0 ? turn * blend : turn;
            }
            const target = Math.min(1, speed / FULL_WIND);
            lift += delta > 0 ? (target - lift) * blend : target - lift;
            head.rotation.y = heading;
            let total = 0;
            joints.forEach((joint, index) => {
                // The tail hangs more than the mouth, which is held open by a ring.
                const fullness = Math.min(1, lift * (1.35 - index * 0.09));
                const flutter =
                    Math.sin(time * (5 + speed * 0.4) - index * 1.3) *
                    0.05 *
                    Math.min(1, speed / 3);
                const angle = -(1 - fullness) * 1.45 + flutter * (index / SEGMENTS + 0.3);
                joint.rotation.z = angle - total;
                joint.rotation.y = flutter * 0.8;
                total = angle;
            });
        },
    };
}
