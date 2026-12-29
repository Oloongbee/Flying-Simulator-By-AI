// Gel coat, trim colours and canopy glass of the ASK 21.
import { DoubleSide, MeshPhysicalMaterial, MeshStandardMaterial } from "three";
import { colorTexture, createCanvas } from "../cockpit/textures";

const REGISTRATION = "B-8021";
const gloss = { roughness: 0.22, metalness: 0.02, clearcoat: 0.8, clearcoatRoughness: 0.12 };

/** Side view of the fuselage, z -2.9 … 5.45 and y -0.7 … 1.0. Top half left side, lower right. */
export function liveryUv(
    rightSide: boolean
): (point: { y: number; z: number }) => [number, number] {
    return ({ y, z }) => {
        const along = (z + 2.9) / 8.35;
        const up = (y + 0.7) / 1.7;
        return [rightSide ? 1 - along : along, rightSide ? up / 2 : 0.5 + up / 2];
    };
}

function liveryTexture() {
    const [canvas, painter] = createCanvas(2048, 1024);
    painter.fillStyle = "#f4f5f3";
    painter.fillRect(0, 0, 2048, 1024);
    for (const rightSide of [false, true]) {
        const x = (z: number) => {
            const along = ((z + 2.9) / 8.35) * 2048;
            return rightSide ? 2048 - along : along;
        };
        const y = (height: number) => (rightSide ? 1024 : 512) - ((height + 0.7) / 1.7) * 512;
        const band = (color: string, points: [number, number][]) => {
            painter.fillStyle = color;
            painter.beginPath();
            points.forEach(([z, height], i) =>
                i ? painter.lineTo(x(z), y(height)) : painter.moveTo(x(z), y(height))
            );
            painter.fill();
        };
        band("#c8252c", [
            [-2.85, -0.14],
            [-1.6, -0.14],
            [0.4, -0.08],
            [5.2, 0.075],
            [5.2, 0.05],
            [0.4, -0.16],
            [-1.6, -0.22],
        ]);
        band("#7d8790", [
            [-2.6, -0.25],
            [-1.4, -0.26],
            [0.6, -0.2],
            [3, -0.01],
            [0.6, -0.23],
            [-1.4, -0.295],
        ]);
        painter.save();
        // The texture is not square in metres: stretch the letters back.
        painter.translate(x(2.45), y(0.11));
        painter.scale(0.82, 1.2);
        painter.fillStyle = "#1c2733";
        painter.font = "bold 32px Arial, Helvetica, sans-serif";
        painter.textAlign = "center";
        painter.textBaseline = "middle";
        painter.fillText(REGISTRATION, 0, 0);
        painter.restore();
    }
    return colorTexture(canvas);
}

export function createMaterials() {
    return {
        livery: new MeshPhysicalMaterial({ ...gloss, map: liveryTexture(), side: DoubleSide }),
        white: new MeshPhysicalMaterial({ ...gloss, color: 0xf4f5f3 }),
        red: new MeshStandardMaterial({ color: 0xc8252c, roughness: 0.4, side: DoubleSide }),
        dark: new MeshStandardMaterial({ color: 0x1d2024, roughness: 0.75 }),
        metal: new MeshStandardMaterial({ color: 0x9aa0a6, roughness: 0.35, metalness: 0.85 }),
        cloth: new MeshStandardMaterial({ color: 0x2f4a6b, roughness: 0.9 }),
        skin: new MeshStandardMaterial({ color: 0xc69276, roughness: 0.8 }),
        glass: new MeshPhysicalMaterial({
            color: 0x6d93a8,
            roughness: 0.03,
            metalness: 0.2,
            transparent: true,
            opacity: 0.24,
            depthWrite: false,
            envMapIntensity: 1.8,
        }),
    };
}

export type Materials = ReturnType<typeof createMaterials>;
