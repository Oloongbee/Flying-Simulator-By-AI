/** The winch and its thin cable in the world scene. */
import {
    BoxGeometry,
    BufferAttribute,
    BufferGeometry,
    Group,
    Line,
    LineBasicMaterial,
    Mesh,
    MeshLambertMaterial,
    Vector3,
} from "three";
import type { AircraftState } from "../core/types";
import { HOOK, type Winch } from "../physics/glider/winch";

const POINTS = 12;

export class CableView {
    readonly group = new Group();
    private readonly geometry = new BufferGeometry();
    private readonly drum: Mesh;
    private readonly hook = new Vector3();

    constructor() {
        const positions = new BufferAttribute(new Float32Array(POINTS * 3), 3);
        this.geometry.setAttribute("position", positions);
        const cable = new Line(this.geometry, new LineBasicMaterial({ color: 0x222222 }));
        cable.frustumCulled = false;
        cable.name = "cable";
        this.drum = new Mesh(
            new BoxGeometry(2.4, 2, 2.4),
            new MeshLambertMaterial({ color: 0xd8a21c })
        );
        this.group.add(cable, this.drum);
        this.group.visible = false;
    }

    update(state: AircraftState, winch: Winch | null): void {
        this.group.visible = !!winch && winch.status !== "off";
        if (!winch || !this.group.visible) return;
        this.drum.position.copy(winch.position);
        this.drum.position.y += 1;
        const attached = winch.status !== "released" && winch.status !== "broken";
        const cable = this.group.children[0];
        cable.visible = attached;
        if (!attached) return;
        this.hook.copy(HOOK).applyQuaternion(state.orientation).add(state.position);
        const positions = this.geometry.getAttribute("position") as BufferAttribute;
        const slack = winch.status === "pulling" ? 0.004 : 0.012;
        const length = this.hook.distanceTo(winch.position);
        for (let index = 0; index < POINTS; index++) {
            const t = index / (POINTS - 1);
            const x = this.hook.x + (winch.position.x - this.hook.x) * t;
            const y = this.hook.y + (winch.position.y + 1.5 - this.hook.y) * t;
            const z = this.hook.z + (winch.position.z - this.hook.z) * t;
            const sag = slack * length * 4 * t * (1 - t);
            positions.setXYZ(index, x, Math.max(winch.position.y + 0.1, y - sag), z);
        }
        positions.needsUpdate = true;
    }
}
