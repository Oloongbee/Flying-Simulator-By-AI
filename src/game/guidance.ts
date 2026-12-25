/** Soft rectangles hung along the 3 degree approach path. */
import { BufferGeometry, Group, LineBasicMaterial, LineLoop, Vector3 } from "three";
import type { AircraftSpec } from "../core/types";
import { isLight } from "./aircraft-profile";
import { glidePathPoint } from "./navigation";
import type { RunwayTarget } from "./runway";

const LIGHT_SPACING = 450;
const COUNT = 12;

export class GuidanceFrames {
    readonly group = new Group();
    private readonly material = new LineBasicMaterial({
        color: 0xf2a93b,
        transparent: true,
        opacity: 0.55,
        depthWrite: false,
    });

    private spacing = LIGHT_SPACING;

    constructor() {
        const corners = [
            [-20, -10],
            [20, -10],
            [20, 10],
            [-20, 10],
        ].map(([x, y]) => new Vector3(x, y, 0));
        const geometry = new BufferGeometry().setFromPoints(corners);
        for (let i = 0; i < COUNT; i++) this.group.add(new LineLoop(geometry, this.material));
        this.group.visible = false;
    }

    /** Larger and further apart for larger aircraft. */
    place(target: RunwayTarget, spec: AircraftSpec): void {
        const light = isLight(spec);
        this.spacing = light ? LIGHT_SPACING : (spec.pattern.finalLength * 1852) / COUNT;
        const scale = light ? 1 : Math.max(1.6, spec.wingSpan / 14);
        const yaw = (-target.end.heading * Math.PI) / 180;
        this.group.children.forEach((frame, index) => {
            frame.position.copy(glidePathPoint(target, (index + 1.5) * this.spacing));
            frame.scale.setScalar(scale);
            frame.rotation.y = yaw;
        });
    }

    /** Hides frames already passed or too close to look through. */
    update(position: Vector3): void {
        if (!this.group.visible) return;
        const aim = this.group.children[0].position;
        const last = this.group.children[COUNT - 1].position;
        const axisX = last.x - aim.x;
        const axisZ = last.z - aim.z;
        const length = Math.hypot(axisX, axisZ);
        const along = ((position.x - aim.x) * axisX + (position.z - aim.z) * axisZ) / length;
        this.group.children.forEach((frame, index) => {
            frame.visible = index * this.spacing < along - 60;
        });
    }
}
