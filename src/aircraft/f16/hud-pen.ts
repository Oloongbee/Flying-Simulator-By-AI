/** Line-drawing buffer of the head-up display, in the tangent plane ahead of the nose. */
import {
    BufferAttribute,
    BufferGeometry,
    DynamicDrawUsage,
    Mesh,
    ShaderMaterial,
    Vector4,
    Vector3,
} from "three";

const CAPACITY = 2400;

/** Stroke glyphs on a 2 x 4 grid: polylines of points written as "xy". */
const GLYPHS: Record<string, string> = {
    "0": "00 20 24 04 00",
    "1": "03 14 10",
    "2": "04 24 22 02 00 20",
    "3": "04 24 20 00,02 22",
    "4": "04 02 22,24 20",
    "5": "24 04 02 22 20 00",
    "6": "24 04 00 20 22 02",
    "7": "04 24 10",
    "8": "00 20 24 04 00,02 22",
    "9": "00 20 24 04 02 22",
    "-": "02 22",
    ".": "10 11",
    G: "24 04 00 20 22 12",
    M: "00 04 12 24 20",
    A: "00 03 14 23 20,02 22",
    B: "00 04 14 23 12 21 10 00,02 12",
    R: "00 04 24 22 02,12 20",
};
const STROKES = new Map(
    Object.entries(GLYPHS).map(([key, value]) => [
        key,
        value.split(",").map((path) => path.split(" ").map((p) => [+p[0], +p[1]])),
    ])
);

/**
 * Collimated: a vertex is a direction, so it lines up with the outside world from any eye
 * position. Fragments are kept only where the sight line passes through the combiner glass.
 */
function material(
    color: number,
    opacity: number,
    aperture: Vector4,
    plane: { value: number }
): ShaderMaterial {
    return new ShaderMaterial({
        transparent: true,
        depthTest: false,
        depthWrite: false,
        uniforms: {
            tint: {
                value: new Vector3(
                    (color >> 16) / 255,
                    ((color >> 8) & 255) / 255,
                    (color & 255) / 255
                ),
            },
            opacity: { value: opacity },
            aperture: { value: aperture },
            plane,
        },
        vertexShader: `
            varying vec3 direction;
            void main() {
                direction = position;
                gl_Position = projectionMatrix * vec4(mat3(viewMatrix) * position, 1.0);
            }`,
        fragmentShader: `
            uniform vec3 tint;
            uniform float opacity;
            uniform vec4 aperture;
            uniform float plane;
            varying vec3 direction;
            void main() {
                if (direction.z > -0.01) discard;
                vec3 hit = cameraPosition + direction * ((plane - cameraPosition.z) / direction.z);
                if (hit.x < aperture.x || hit.x > aperture.z) discard;
                if (hit.y < aperture.y || hit.y > aperture.w) discard;
                gl_FragColor = vec4(tint, opacity);
            }`,
    });
}

/** Glass rectangle in the body frame: left, bottom, right, top and its station. */
export function createPen(aperture: Vector4, station: number) {
    const plane = { value: station };
    const layers = [
        { half: 0.0026, color: 0x022008, opacity: 0.55 },
        { half: 0.00105, color: 0x52ff78, opacity: 1 },
    ].map(({ half, color, opacity }, index) => {
        const geometry = new BufferGeometry();
        const positions = new BufferAttribute(new Float32Array(CAPACITY * 18), 3);
        positions.setUsage(DynamicDrawUsage);
        geometry.setAttribute("position", positions);
        const mesh = new Mesh(geometry, material(color, opacity, aperture, plane));
        mesh.frustumCulled = false;
        mesh.renderOrder = 20 + index;
        return { half, geometry, positions, mesh };
    });
    let count = 0;

    /** A segment between two points of the tangent plane (x right, y up, 1 unit ahead). */
    const line = (x0: number, y0: number, x1: number, y1: number): void => {
        if (count >= CAPACITY) return;
        const length = Math.hypot(x1 - x0, y1 - y0);
        if (length < 1e-6) return;
        for (const { half, positions } of layers) {
            const alongX = ((x1 - x0) / length) * half;
            const alongY = ((y1 - y0) / length) * half;
            const array = positions.array as Float32Array;
            let at = count * 18;
            const put = (x: number, y: number) => {
                array[at++] = x;
                array[at++] = y;
                array[at++] = -1;
            };
            const ax = x0 - alongX;
            const ay = y0 - alongY;
            const bx = x1 + alongX;
            const by = y1 + alongY;
            put(ax + alongY, ay - alongX);
            put(bx + alongY, by - alongX);
            put(bx - alongY, by + alongX);
            put(ax + alongY, ay - alongX);
            put(bx - alongY, by + alongX);
            put(ax - alongY, ay + alongX);
        }
        count++;
    };

    /** Text with the digit height `size`; `align` -1 left, 0 centred, 1 right. */
    const write = (value: string, x: number, y: number, size: number, align = 0): void => {
        const unit = size / 4;
        const width = value.length * unit * 3.2 - unit * 1.2;
        let left = x - (width * (align + 1)) / 2;
        for (const character of value) {
            for (const path of STROKES.get(character) ?? []) {
                for (let i = 1; i < path.length; i++) {
                    const [from, to] = [path[i - 1], path[i]];
                    line(
                        left + from[0] * unit,
                        y + (from[1] - 2) * unit,
                        left + to[0] * unit,
                        y + (to[1] - 2) * unit
                    );
                }
            }
            left += unit * 3.2;
        }
    };

    return {
        meshes: layers.map((layer) => layer.mesh),
        line,
        write,
        begin(): void {
            count = 0;
        },
        end(): void {
            for (const { geometry, positions } of layers) {
                geometry.setDrawRange(0, count * 6);
                positions.clearUpdateRanges();
                positions.addUpdateRange(0, count * 18);
                positions.needsUpdate = true;
            }
        },
    };
}

export type Pen = ReturnType<typeof createPen>;
