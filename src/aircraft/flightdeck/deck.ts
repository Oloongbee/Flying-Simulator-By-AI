/** Shared state while a flight deck is assembled: batches, controls and per-frame updaters. */
import { Group, Mesh, MeshBasicMaterial, Quaternion } from "three";
import type { CockpitAction, CockpitControl, CockpitUpdate, ControlInputs } from "../../core/types";
import { box, mesh, StaticBatch, Triple } from "../cockpit/geometry";
import { createAtlas } from "./atlas";
import { createIndicators } from "./indicators";
import { createDeckMaterials, DeckTheme } from "./materials";
import { Surface, SurfaceSpec } from "./surface";

export type Updater = (update: CockpitUpdate) => void;

const HIT_MATERIAL = new MeshBasicMaterial();

export const clamp = (value: number, low = 0, high = 1) => Math.min(high, Math.max(low, value));

export class Deck {
    /** Everything inside is authored relative to the eye height and station, x from the centre. */
    readonly group = new Group();
    readonly materials;
    readonly batch = new StaticBatch();
    readonly atlas = createAtlas();
    readonly indicators;
    readonly controls: CockpitControl[] = [];
    readonly updaters: Updater[] = [];
    /** Latest control positions, used to turn relative drags into absolute actions. */
    inputs: ControlInputs | null = null;

    constructor(readonly theme: DeckTheme) {
        this.materials = createDeckMaterials(theme);
        this.indicators = createIndicators(this.materials);
        this.updaters.push(({ controls }) => {
            this.inputs = controls;
        });
    }

    surface(spec: Omit<SurfaceSpec, "color"> & { color?: string }): Surface {
        const surface = new Surface(this.atlas, this.batch, {
            color: this.theme.face,
            ...spec,
        });
        surface.face();
        return surface;
    }

    /** A moving assembly with its own few draw calls; too small to be worth a shadow pass. */
    moving(position: Triple, build: (batch: StaticBatch) => void, parent = this.group): Group {
        const group = new Group();
        group.position.set(...position);
        const batch = new StaticBatch();
        build(batch);
        batch.build(group);
        for (const child of group.children) child.castShadow = false;
        parent.add(group);
        return group;
    }

    /** Invisible pointer target. */
    hit(size: Triple, position: Triple, parent = this.group, rotation?: Quaternion): Mesh {
        const zone = mesh(box(...size), HIT_MATERIAL, position);
        zone.visible = false;
        if (rotation) zone.quaternion.copy(rotation);
        parent.add(zone);
        return zone;
    }

    /** Push button or knob: left click and wheel up give +1. */
    click(label: string, zone: Mesh, action: (direction: 1 | -1) => CockpitAction): void {
        this.controls.push({ label, object: zone, interaction: "click", onStep: action });
    }

    drag(
        label: string,
        zone: Mesh,
        onDrag: (amount: number, inputs: ControlInputs) => CockpitAction | null,
        onStep?: (direction: 1 | -1, inputs: ControlInputs) => CockpitAction | null
    ): void {
        this.controls.push({
            label,
            object: zone,
            interaction: "drag",
            onDrag: (amount) => (this.inputs ? onDrag(amount, this.inputs) : null),
            onStep: onStep && ((step) => (this.inputs ? onStep(step, this.inputs) : null)),
        });
    }

    finish(): void {
        this.batch.build(this.group);
        // Low or enclosed surfaces throw no visible shadow; skipping them saves a pass each.
        const { carpet, plastic, seat } = this.materials;
        for (const child of this.group.children) {
            if (child instanceof Mesh && [carpet, plastic, seat].includes(child.material)) {
                child.castShadow = false;
            }
        }
        this.indicators.build(this.group, this.updaters);
    }
}
