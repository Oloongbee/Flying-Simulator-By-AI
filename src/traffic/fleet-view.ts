/** Draws the other aircraft: whole models close by, points of light far away. */
import {
    BufferAttribute,
    BufferGeometry,
    Group,
    Mesh,
    Points,
    PointsMaterial,
    type Scene,
    type Vector3,
} from "three";
import { AIRCRAFT_KITS } from "../aircraft/registry";
import type { AircraftExterior, AircraftId } from "../core/types";
import { glowTexture } from "../aircraft/exterior/textures";
import type { Mover } from "./mover";

/** Metres up to which models are drawn, move their parts, and cast shadows. */
const SEEN = 9000;
const LIVELY = 2500;
const SHADOWS = 350;
const MOST = 8;
/** Seconds between two models being built, so that the picture does not stop for long. */
const BUILD_PAUSE = 1.5;

interface Model {
    id: AircraftId;
    exterior: AircraftExterior;
    meshes: Mesh[];
    shadows: boolean;
    owner: Mover | null;
}

export class FleetView {
    private readonly models: Model[] = [];
    private readonly places = new Float32Array(MOST * 3);
    private readonly lights: Points<BufferGeometry, PointsMaterial>;
    private pause = 0;

    constructor(private readonly scene: Scene) {
        const geometry = new BufferGeometry();
        geometry.setAttribute("position", new BufferAttribute(this.places, 3));
        const material = new PointsMaterial({
            map: glowTexture(),
            size: 7,
            sizeAttenuation: false,
            color: 0xfff2d6,
            transparent: true,
            depthWrite: false,
            fog: false,
        });
        this.lights = new Points(geometry, material);
        this.lights.frustumCulled = false;
        scene.add(this.lights);
    }

    /** Builds what is missing for these aircraft now, not in the middle of the flight. */
    prepare(types: readonly AircraftId[]): void {
        for (const id of new Set(types)) {
            const wanted = types.filter((type) => type === id).length;
            const present = this.models.filter((model) => model.id === id).length;
            for (let count = present; count < wanted; count++) this.release(this.build(id));
        }
    }

    /** `night` 0 … 1; `delta` 0 while paused. */
    update(movers: readonly Mover[], eye: Vector3, night: number, delta: number): void {
        this.pause -= delta;
        for (const model of this.models) {
            if (model.owner && !movers.includes(model.owner)) this.release(model);
        }
        let lit = 0;
        for (const mover of movers) {
            const range = mover.state.position.distanceTo(eye);
            const model = range < SEEN ? this.modelOf(mover) : null;
            if (model) this.draw(model, mover, range, delta);
            if (mover.state.onGround || range < 1200 || lit >= MOST) continue;
            mover.state.position.toArray(this.places, lit * 3);
            lit += 1;
        }
        const { geometry, material } = this.lights;
        geometry.setDrawRange(0, lit);
        geometry.attributes.position.needsUpdate = true;
        this.lights.visible = lit > 0;
        material.opacity = 0.35 + 0.65 * night;
    }

    private modelOf(mover: Mover): Model | null {
        const own = this.models.find(({ owner }) => owner === mover);
        if (own) return own;
        let model = this.models.find(({ owner, id }) => !owner && id === mover.type);
        if (!model) {
            if (this.pause > 0) return null;
            this.pause = BUILD_PAUSE;
            model = this.build(mover.type);
        }
        model.owner = mover;
        return model;
    }

    private build(id: AircraftId): Model {
        const exterior = AIRCRAFT_KITS[id].createExterior();
        const meshes: Mesh[] = [];
        exterior.group.traverse((node) => {
            if (node instanceof Mesh && node.castShadow) meshes.push(node);
        });
        const root: Group = exterior.group;
        this.scene.add(root);
        const model: Model = { id, exterior, meshes, shadows: true, owner: null };
        this.models.push(model);
        return model;
    }

    private draw(model: Model, mover: Mover, range: number, delta: number): void {
        const { group } = model.exterior;
        const { state, controls } = mover.figure;
        group.visible = true;
        group.position.copy(state.position);
        group.quaternion.copy(state.orientation);
        if (range < LIVELY || delta === 0) model.exterior.update(state, controls, delta);
        const shadows = range < SHADOWS;
        if (shadows === model.shadows) return;
        model.shadows = shadows;
        for (const mesh of model.meshes) mesh.castShadow = shadows;
    }

    private release(model: Model): void {
        model.owner = null;
        model.exterior.group.visible = false;
    }
}
