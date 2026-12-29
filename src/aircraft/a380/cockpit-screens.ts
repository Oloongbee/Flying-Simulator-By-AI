/** Eight portrait screens: five on the main panel, the system display and two outboard. */
import { BufferGeometry, Euler, Matrix4, Mesh, MeshBasicMaterial, PlaneGeometry } from "three";
import { Quaternion, Vector3 } from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import type { CockpitOptions } from "../cockpit-options";
import { box, mesh, Triple } from "../cockpit/geometry";
import { type A380Screen, createA380Display } from "../displays/a380";
import type { Deck } from "../flightdeck/deck";
import type { Surface } from "../flightdeck/surface";

/** Width divided by height of the glass. */
const ASPECT = 800 / 1040;

export interface Placement {
    kind: A380Screen;
    matrix: Matrix4;
    width: number;
}

export function onSurface(
    kind: A380Screen,
    surface: Surface,
    x: number,
    y: number,
    width: number
): Placement {
    const matrix = new Matrix4().multiplyMatrices(
        surface.matrix,
        new Matrix4().setPosition(x, y, 0)
    );
    return { kind, matrix, width };
}

/** Free standing screen turned towards the middle by `yaw` radians. */
export function freeScreen(
    kind: A380Screen,
    position: Triple,
    yaw: number,
    width: number
): Placement {
    const turn = new Quaternion().setFromEuler(new Euler(-0.1, yaw, 0, "YXZ"));
    const matrix = new Matrix4().compose(new Vector3(...position), turn, new Vector3(1, 1, 1));
    return { kind, matrix, width };
}

export function createPortraitScreens(
    deck: Deck,
    options: CockpitOptions,
    placements: Placement[]
): void {
    const { materials, batch } = deck;
    const quads = new Map<A380Screen, BufferGeometry[]>();
    for (const { kind, matrix, width } of placements) {
        const height = width / ASPECT;
        const rim = width * 0.07;
        const bar = (w: number, h: number, x: number, y: number) => {
            const geometry = box(w, h, 0.012, rim * 0.3).translate(x, y, 0.006);
            batch.add(geometry.applyMatrix4(matrix), materials.bezel);
        };
        for (const side of [-1, 1]) {
            bar(width + rim * 2, rim, 0, (side * (height + rim)) / 2);
            bar(rim, height, (side * (width + rim)) / 2, 0);
        }
        const quad = new PlaneGeometry(width, height).translate(0, 0, 0.004).applyMatrix4(matrix);
        const list = quads.get(kind);
        if (list) list.push(quad);
        else quads.set(kind, [quad]);
    }
    for (const [kind, list] of quads) {
        const display = createA380Display(kind, { ...options, style: "airbus" });
        const material = new MeshBasicMaterial({ map: display.texture, toneMapped: false });
        const result: Mesh = mesh(mergeGeometries(list), material);
        deck.group.add(result);
        deck.updaters.push((update) => {
            const powered = update.state.busVoltage > 1;
            material.color.setScalar(powered ? 1 - update.lighting.nightFactor * 0.3 : 0);
            display.update(update);
        });
    }
}
