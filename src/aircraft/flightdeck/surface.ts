/** A flat instrument panel in space: printed face plus hardware mounted on it. */
import {
    BufferAttribute,
    BufferGeometry,
    Material,
    Matrix4,
    PlaneGeometry,
    Quaternion,
    Vector3,
} from "three";
import { box, knob, StaticBatch, Triple } from "../cockpit/geometry";
import type { Atlas, Painter, Region } from "./atlas";

export interface SurfaceSpec {
    /** Lower and upper edge as [y, z]; the face looks towards right x up. */
    from: [number, number];
    to: [number, number];
    x?: number;
    width: number;
    /** CSS colour of the paint. */
    color: string;
    /** Pixels per metre of the printing. */
    density?: number;
}

export class Surface {
    readonly width: number;
    readonly height: number;
    readonly matrix = new Matrix4();
    readonly quaternion = new Quaternion();
    readonly paint: Painter;
    private readonly region: Region;

    constructor(
        private readonly atlas: Atlas,
        private readonly decals: StaticBatch,
        spec: SurfaceSpec
    ) {
        const bottom = new Vector3(spec.x ?? 0, spec.from[0], spec.from[1]);
        const top = new Vector3(spec.x ?? 0, spec.to[0], spec.to[1]);
        const up = top.clone().sub(bottom);
        this.height = up.length();
        this.width = spec.width;
        up.normalize();
        const right = new Vector3(1, 0, 0);
        this.matrix.makeBasis(right, up, right.clone().cross(up));
        this.quaternion.setFromRotationMatrix(this.matrix);
        this.matrix.setPosition(bottom.add(top).multiplyScalar(0.5));
        const [region, paint] = atlas.allocate(this.width, this.height, spec.density ?? 1700);
        this.region = region;
        this.paint = paint;
        paint.rect(0, 0, this.width, this.height, spec.color);
    }

    /** Body position of a point of the face, `lift` metres above it. */
    point(x: number, y: number, lift = 0): Vector3 {
        return new Vector3(x, y, lift).applyMatrix4(this.matrix);
    }

    triple(x: number, y: number, lift = 0): Triple {
        return this.point(x, y, lift).toArray();
    }

    /** Shows the printed rectangle at (x, y) as a quad `lift` metres above the face. */
    decal(x: number, y: number, width: number, height: number, lift = 0): void {
        const quad = new PlaneGeometry(width, height);
        const uv = quad.getAttribute("uv") as BufferAttribute;
        const { left, top, density } = this.region;
        for (let i = 0; i < uv.count; i++) {
            const alongX = x + (uv.getX(i) - 0.5) * width + this.width / 2;
            const alongY = this.height / 2 - y - (uv.getY(i) - 0.5) * height;
            uv.setXY(
                i,
                (left + alongX * density) / this.atlas.size,
                1 - (top + alongY * density) / this.atlas.size
            );
        }
        this.mount(this.decals, quad, this.atlas.material, x, y, lift);
    }

    face(): void {
        this.decal(0, 0, this.width, this.height);
    }

    /** Adds geometry authored with +z pointing out of the face. */
    mount(
        batch: StaticBatch,
        geometry: BufferGeometry,
        material: Material,
        x: number,
        y: number,
        lift = 0
    ): void {
        geometry.translate(x, y, lift).applyMatrix4(this.matrix);
        batch.add(geometry, material);
    }

    /** A raised block whose top keeps the printing underneath (push button, bezel). */
    raise(
        batch: StaticBatch,
        material: Material,
        x: number,
        y: number,
        width: number,
        height: number,
        depth: number
    ): void {
        this.mount(batch, box(width, height, depth), material, x, y, depth / 2);
        this.decal(x, y, width * 0.94, height * 0.94, depth + 0.0006);
    }

    /** A knob with a pointer line, axis out of the face. */
    knob(
        batch: StaticBatch,
        body: Material,
        mark: Material,
        x: number,
        y: number,
        radius: number,
        depth = 0.018
    ): void {
        this.mount(batch, knob(radius, depth, 18), body, x, y, depth / 2);
        this.mount(batch, knob(radius * 1.18, 0.004, 18), body, x, y, 0.002);
        this.mount(batch, box(0.002, radius, 0.001), mark, x, y + radius / 2, depth + 0.0006);
    }
}
