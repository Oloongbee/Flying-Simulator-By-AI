/** Lamps, toggle switches and numeric windows, each family sharing one draw call. */
import {
    BufferAttribute,
    Color,
    Group,
    InstancedMesh,
    Matrix4,
    Mesh,
    MeshBasicMaterial,
    PlaneGeometry,
    Quaternion,
    Vector3,
} from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import type { CockpitUpdate } from "../../core/types";
import { cylinder } from "../cockpit/geometry";
import { colorTexture, createCanvas } from "../cockpit/textures";
import type { DeckMaterials } from "./materials";
import type { Surface } from "./surface";

export const LAMP = {
    off: 0x101213,
    green: 0x35ff6a,
    amber: 0xffa618,
    red: 0xff2a1c,
    white: 0xe8f0ff,
    blue: 0x48b8ff,
};

interface Lamp {
    matrix: Matrix4;
    color: (update: CockpitUpdate) => number;
}

interface Toggle {
    position: Vector3;
    quaternion: Quaternion;
    /** True tips the lever towards the top of its panel. */
    on: (update: CockpitUpdate) => boolean;
}

interface Readout {
    surface: Surface;
    x: number;
    y: number;
    width: number;
    height: number;
    color: string;
    value: (update: CockpitUpdate) => string;
}

const CELL_WIDTH = 256;
const CELL_HEIGHT = 80;

function buildLamps(lamps: Lamp[], group: Group): (update: CockpitUpdate) => void {
    const material = new MeshBasicMaterial({ toneMapped: false });
    const result = new InstancedMesh(new PlaneGeometry(1, 1), material, lamps.length);
    const shown = lamps.map(() => -1);
    const color = new Color();
    lamps.forEach((lamp, index) => {
        result.setMatrixAt(index, lamp.matrix);
        result.setColorAt(index, color.set(LAMP.off));
    });
    group.add(result);
    return (update) => {
        for (let i = 0; i < lamps.length; i++) {
            const next = update.state.busVoltage > 1 ? lamps[i].color(update) : LAMP.off;
            if (next === shown[i]) continue;
            shown[i] = next;
            result.setColorAt(i, color.set(next));
            if (result.instanceColor) result.instanceColor.needsUpdate = true;
        }
    };
}

function buildToggles(
    toggles: Toggle[],
    materials: DeckMaterials,
    group: Group
): (update: CockpitUpdate) => void {
    const stem = cylinder(0.0032, 0.0045, 0.022, 8).rotateX(Math.PI / 2);
    const tip = cylinder(0.006, 0.0052, 0.012, 10).rotateX(Math.PI / 2);
    stem.translate(0, 0, 0.011);
    tip.translate(0, 0, 0.025);
    const geometry = mergeGeometries([stem, tip]);
    const result = new InstancedMesh(geometry, materials.metal, toggles.length);
    result.frustumCulled = false;
    const matrix = new Matrix4();
    const tilted = new Quaternion();
    const tilt = new Quaternion();
    const scale = new Vector3(1, 1, 1);
    const axis = new Vector3(1, 0, 0);
    const shown = toggles.map(() => null as boolean | null);
    group.add(result);
    return (update) => {
        for (let i = 0; i < toggles.length; i++) {
            const on = toggles[i].on(update);
            if (on === shown[i]) continue;
            shown[i] = on;
            tilt.setFromAxisAngle(axis, on ? -0.5 : 0.5);
            tilted.copy(toggles[i].quaternion).multiply(tilt);
            result.setMatrixAt(i, matrix.compose(toggles[i].position, tilted, scale));
            result.instanceMatrix.needsUpdate = true;
        }
    };
}

function buildReadouts(readouts: Readout[], group: Group): (update: CockpitUpdate) => void {
    const height = readouts.length * CELL_HEIGHT;
    const [canvas, context] = createCanvas(CELL_WIDTH, height);
    const texture = colorTexture(canvas);
    const quads = readouts.map((readout, index) => {
        const quad = new PlaneGeometry(readout.width, readout.height);
        const uv = quad.getAttribute("uv") as BufferAttribute;
        for (let i = 0; i < uv.count; i++) {
            uv.setY(i, 1 - ((index + 1 - uv.getY(i)) * CELL_HEIGHT) / height);
        }
        quad.translate(readout.x, readout.y, 0.0022).applyMatrix4(readout.surface.matrix);
        return quad;
    });
    const material = new MeshBasicMaterial({ map: texture, toneMapped: false });
    group.add(new Mesh(mergeGeometries(quads), material));
    const shown = readouts.map(() => "?");
    return (update) => {
        for (let i = 0; i < readouts.length; i++) {
            const readout = readouts[i];
            const next = update.state.busVoltage > 1 ? readout.value(update) : "";
            if (next === shown[i]) continue;
            shown[i] = next;
            const top = i * CELL_HEIGHT;
            context.fillStyle = "#0b0c0d";
            context.fillRect(0, top, CELL_WIDTH, CELL_HEIGHT);
            // The window is narrower than the cell, so squeeze the digits back into proportion.
            const squeeze =
                (CELL_WIDTH / CELL_HEIGHT) * (readout.height / Math.max(readout.width, 0.001));
            context.save();
            context.translate(CELL_WIDTH / 2, top + CELL_HEIGHT / 2);
            context.scale(squeeze, 1);
            context.font = '600 62px "Menlo", "Consolas", monospace';
            context.textAlign = "center";
            context.textBaseline = "middle";
            context.fillStyle = readout.color;
            context.fillText(next, 0, 3);
            context.restore();
            texture.needsUpdate = true;
        }
    };
}

export function createIndicators(materials: DeckMaterials) {
    const lamps: Lamp[] = [];
    const toggles: Toggle[] = [];
    const readouts: Readout[] = [];
    return {
        lamp(
            surface: Surface,
            x: number,
            y: number,
            width: number,
            height: number,
            lift: number,
            color: Lamp["color"]
        ): void {
            const matrix = surface.matrix
                .clone()
                .multiply(new Matrix4().makeTranslation(x, y, lift))
                .multiply(new Matrix4().makeScale(width, height, 1));
            lamps.push({ matrix, color });
        },
        toggle(surface: Surface, x: number, y: number, on: Toggle["on"]): void {
            const position = surface.point(x, y, 0.002);
            toggles.push({ position, quaternion: surface.quaternion, on });
        },
        readout(readout: Readout): void {
            readouts.push(readout);
        },
        build(group: Group, updaters: ((update: CockpitUpdate) => void)[]): void {
            if (lamps.length) updaters.push(buildLamps(lamps, group));
            if (toggles.length) updaters.push(buildToggles(toggles, materials, group));
            if (readouts.length) updaters.push(buildReadouts(readouts, group));
        },
    };
}
