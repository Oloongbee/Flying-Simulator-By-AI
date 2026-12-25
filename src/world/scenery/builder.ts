/** Accumulates vertex-coloured primitives into one flat-shaded geometry. */
import {
    BoxGeometry,
    BufferGeometry,
    Color,
    CylinderGeometry,
    Float32BufferAttribute,
    Matrix4,
    Quaternion,
    Euler,
    Vector3,
} from "three";

export class MeshBuilder {
    private readonly positions: number[] = [];
    private readonly normals: number[] = [];
    private readonly colors: number[] = [];
    /** Applied on top of each primitive's own placement. */
    readonly frame = new Matrix4();

    add(source: BufferGeometry, color: number, matrix: Matrix4): void {
        const geometry = source.index ? source.toNonIndexed() : source.clone();
        geometry.applyMatrix4(new Matrix4().multiplyMatrices(this.frame, matrix));
        const position = geometry.getAttribute("position");
        const normal = geometry.getAttribute("normal");
        const tint = new Color(color);
        for (let index = 0; index < position.count; index++) {
            this.positions.push(position.getX(index), position.getY(index), position.getZ(index));
            this.normals.push(normal.getX(index), normal.getY(index), normal.getZ(index));
            this.colors.push(tint.r, tint.g, tint.b);
        }
        geometry.dispose();
    }

    /** Box whose base centre is at (x, y, z). */
    box(
        x: number,
        y: number,
        z: number,
        width: number,
        height: number,
        depth: number,
        color: number,
        yaw = 0
    ): void {
        this.add(
            new BoxGeometry(width, height, depth),
            color,
            placement(x, y + height / 2, z, 0, yaw, 0)
        );
    }

    /** Vertical cylinder or frustum standing at (x, y, z). */
    cylinder(
        x: number,
        y: number,
        z: number,
        bottom: number,
        top: number,
        height: number,
        color: number,
        sides = 8
    ): void {
        this.add(
            new CylinderGeometry(top, bottom, height, sides),
            color,
            placement(x, y + height / 2, z)
        );
    }

    /** Thin square beam between two points. */
    beam(from: Vector3, to: Vector3, thickness: number, color: number): void {
        const direction = to.clone().sub(from);
        const turn = new Quaternion().setFromUnitVectors(
            new Vector3(0, 1, 0),
            direction.clone().normalize()
        );
        const middle = from.clone().add(to).multiplyScalar(0.5);
        this.add(
            new BoxGeometry(thickness, direction.length(), thickness),
            color,
            new Matrix4().compose(middle, turn, new Vector3(1, 1, 1))
        );
    }

    build(): BufferGeometry {
        const geometry = new BufferGeometry();
        geometry.setAttribute("position", new Float32BufferAttribute(this.positions, 3));
        geometry.setAttribute("normal", new Float32BufferAttribute(this.normals, 3));
        geometry.setAttribute("color", new Float32BufferAttribute(this.colors, 3));
        return geometry;
    }
}

export function placement(x: number, y: number, z: number, pitch = 0, yaw = 0, roll = 0): Matrix4 {
    return new Matrix4().compose(
        new Vector3(x, y, z),
        new Quaternion().setFromEuler(new Euler(pitch, yaw, roll)),
        new Vector3(1, 1, 1)
    );
}
