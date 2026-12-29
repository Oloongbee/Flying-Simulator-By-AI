/** Renderer, aircraft instances and the two-pass picture. */
import { ACESFilmicToneMapping, PCFShadowMap, Scene, SRGBColorSpace, WebGLRenderer } from "three";
import { AIRCRAFT_KITS } from "../aircraft/registry";
import { AIRCRAFT_SPECS } from "../core/aircraft-specs";
import type {
    AircraftExterior,
    AircraftId,
    AircraftState,
    Cockpit,
    ControlInputs,
    FloorPoint,
    ViewMode,
    World,
} from "../core/types";
import { isLight } from "./aircraft-profile";
import type { CameraRig } from "./camera";
import { disposeModel } from "./dispose";
import type { Quality } from "./settings";

const PIXEL_RATIO = { low: 1, medium: 1.5, high: 2 };

export function createRenderer(canvas: HTMLCanvasElement): WebGLRenderer {
    const renderer = new WebGLRenderer({ canvas, antialias: true });
    renderer.toneMapping = ACESFilmicToneMapping;
    renderer.outputColorSpace = SRGBColorSpace;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = PCFShadowMap;
    renderer.autoClear = false;
    return renderer;
}

interface AircraftModels {
    id: AircraftId;
    cockpit: Cockpit;
    exterior: AircraftExterior;
    insideExterior: AircraftExterior;
}

/** Half width of the shadowed square; the Cessna keeps the original size. */
function shadowExtent(id: AircraftId): number {
    const spec = AIRCRAFT_SPECS[id];
    return isLight(spec) ? 45 : Math.max(45, Math.max(spec.wingSpan, spec.length) * 0.9);
}

export class FlightScene {
    private models: AircraftModels | null = null;
    private readonly cockpitScene = new Scene();
    private quality: Quality = "high";
    private ratio = 2;
    private frameTime = 0;
    private frames = 0;
    private raiseDelay = 0;

    constructor(
        readonly renderer: WebGLRenderer,
        readonly world: World
    ) {}

    get cockpit(): Cockpit {
        return this.loaded.cockpit;
    }

    has(id: AircraftId): boolean {
        return this.models?.id === id;
    }

    /** Builds the models of one aircraft type and drops those of the previous one. */
    setAircraft(id: AircraftId): void {
        if (this.has(id)) return;
        const kit = AIRCRAFT_KITS[id];
        const previous = this.models;
        if (previous) {
            disposeModel(previous.exterior.group);
            disposeModel(previous.insideExterior.group);
            disposeModel(previous.cockpit.group);
        }
        const { mapCanvas, mapExtent } = this.world;
        const models: AircraftModels = {
            id,
            cockpit: kit.createCockpit({ mapCanvas, mapExtent }),
            exterior: kit.createExterior(),
            insideExterior: kit.createExterior(),
        };
        this.models = models;
        this.world.scene.add(models.exterior.group);
        models.insideExterior.setMode("fromInside");
        // The skin has no window openings, so its shadow would keep the sun out of the cabin.
        if (models.cockpit.cabin) {
            models.insideExterior.group.traverse((node) => (node.castShadow = false));
        }
        // The cockpit group brings its own sun, sky and night lamps in body axes.
        this.cockpitScene.add(models.cockpit.group, models.insideExterior.group);
        this.world.setShadowExtent(shadowExtent(id));
    }

    private get loaded(): AircraftModels {
        if (!this.models) throw new Error("No aircraft loaded");
        return this.models;
    }

    setQuality(quality: Quality): void {
        this.quality = quality;
        this.ratio = Math.min(window.devicePixelRatio, PIXEL_RATIO[quality]);
        this.renderer.shadowMap.enabled = quality !== "low";
        this.resize();
    }

    /** Shows the cabin around the captain, or hides it with null. */
    setWalker(point: FloorPoint | null): void {
        this.loaded.cockpit.cabin?.setWalker(point, this.quality !== "low");
    }

    resize(): void {
        this.renderer.setPixelRatio(this.ratio);
        this.renderer.setSize(window.innerWidth, window.innerHeight, false);
    }

    /** Lowers the resolution when frames are slow and restores it when there is headroom. */
    adapt(delta: number): void {
        // Hitches from loading say nothing about the steady frame rate.
        if (delta > 0.08) {
            this.frameTime = this.frames = 0;
            return;
        }
        this.frameTime += delta;
        this.frames += 1;
        if (this.frameTime < 2) return;
        const average = this.frameTime / this.frames;
        this.frameTime = this.frames = 0;
        const cap = Math.min(window.devicePixelRatio, PIXEL_RATIO[this.quality]);
        let next = this.ratio;
        this.raiseDelay = Math.max(0, this.raiseDelay - 1);
        if (average > 0.0185) next = Math.max(0.75, this.ratio - 0.25);
        else if (average < 0.0175 && this.raiseDelay === 0) next = Math.min(cap, this.ratio + 0.25);
        if (next !== this.ratio) {
            // Wait about a minute before trying a higher resolution again, so it does not oscillate.
            if (next < this.ratio) this.raiseDelay = 30;
            this.ratio = next;
            this.resize();
        }
    }

    updateAircraft(state: AircraftState, controls: ControlInputs, delta: number): void {
        const { exterior, insideExterior } = this.loaded;
        exterior.update(state, controls, delta);
        exterior.group.position.copy(state.position);
        exterior.group.quaternion.copy(state.orientation);
        insideExterior.update(state, controls, delta);
        insideExterior.group.position.set(0, 0, 0);
        insideExterior.group.quaternion.identity();
    }

    render(rig: CameraRig, view: ViewMode | "menu"): void {
        const inside = view === "cockpit" || view === "cabin";
        const { lighting, scene } = this.world;
        this.loaded.exterior.setMode(inside ? "shadowOnly" : "full");
        this.renderer.toneMappingExposure = lighting.exposure;
        this.renderer.clear();
        this.renderer.render(scene, rig.world);
        if (!inside) return;
        this.renderer.clearDepth();
        this.renderer.render(this.cockpitScene, rig.body);
    }
}
