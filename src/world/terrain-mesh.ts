/** Camera-following nested grid rings with geomorphing between levels. */
import { BufferAttribute, BufferGeometry, Group, Mesh, type Material, type Vector3 } from "three";

/** Cells across one level; divisible by 4 so the hole lines up with the finer level. */
const CELLS = 192;
/** Finest spacing; texel centres of the 48 m heightmap fall on its vertices. */
const FINE_SPACING = 12;
const LEVELS = 7;

/** Morph window in cells from the camera; finished before the outer edge of a level. */
export const MORPH_START = 68;
export const MORPH_END = 92;

function createGeometries(): { full: BufferGeometry; rings: BufferGeometry[] } {
    const half = CELLS / 2;
    const stride = CELLS + 1;
    const positions = new Float32Array(stride * stride * 3);
    for (let row = 0; row < stride; row++) {
        for (let column = 0; column < stride; column++) {
            positions.set([column - half, 0, row - half], (row * stride + column) * 3);
        }
    }
    const position = new BufferAttribute(positions, 3);
    const build = (holeX: number, holeZ: number, hole: number): BufferGeometry => {
        const indices: number[] = [];
        for (let row = 0; row < CELLS; row++) {
            for (let column = 0; column < CELLS; column++) {
                const x = column - half - holeX;
                const z = row - half - holeZ;
                if (x >= -hole && x < hole && z >= -hole && z < hole) continue;
                const corner = row * stride + column;
                const below = corner + stride;
                indices.push(corner, below, corner + 1, corner + 1, below, below + 1);
            }
        }
        const geometry = new BufferGeometry();
        geometry.setAttribute("position", position);
        geometry.setIndex(indices);
        return geometry;
    };
    const quarter = CELLS / 4;
    return {
        full: build(0, 0, 0),
        rings: [
            build(0, 0, quarter),
            build(1, 0, quarter),
            build(0, 1, quarter),
            build(1, 1, quarter),
        ],
    };
}

export interface Clipmap {
    group: Group;
    update(cameraPosition: Vector3): void;
}

export function createClipmap(material: Material): Clipmap {
    const { full, rings } = createGeometries();
    const group = new Group();
    group.name = "terrain";
    const meshes: Mesh[] = [];
    for (let level = 0; level < LEVELS; level++) {
        const mesh = new Mesh(level === 0 ? full : rings[0], material);
        const spacing = FINE_SPACING * 2 ** level;
        mesh.scale.set(spacing, 1, spacing);
        mesh.frustumCulled = false;
        mesh.receiveShadow = level === 0;
        meshes.push(mesh);
        group.add(mesh);
    }
    return {
        group,
        update(cameraPosition) {
            let finerX = 0;
            let finerZ = 0;
            meshes.forEach((mesh, level) => {
                const spacing = FINE_SPACING * 2 ** level;
                const x = Math.floor(cameraPosition.x / (spacing * 2)) * spacing * 2;
                const z = Math.floor(cameraPosition.z / (spacing * 2)) * spacing * 2;
                if (level > 0) {
                    const holeX = Math.round((finerX - x) / spacing);
                    const holeZ = Math.round((finerZ - z) / spacing);
                    mesh.geometry = rings[holeX + holeZ * 2];
                }
                mesh.position.set(x, 0, z);
                finerX = x;
                finerZ = z;
            });
        },
    };
}
