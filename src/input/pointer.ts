/** Mouse on the 3D view: cockpit controls, head look, zoom and the mouse yoke. */
import { Object3D, PerspectiveCamera, Raycaster, Vector2 } from "three";
import type { Cockpit, CockpitAction, CockpitControl } from "../core/types";
import { clamp } from "./shaping";

export interface PointerHost {
    /** False while menus are open. */
    enabled(): boolean;
    /** The cockpit while its view is active, otherwise null. */
    cockpit(): Cockpit | null;
    camera: PerspectiveCamera;
    action(action: CockpitAction): void;
    look(dx: number, dy: number): void;
    zoom(steps: number): void;
    tooltip(text: string, x: number, y: number): void;
}

export class PointerInput {
    readonly yoke = { aileron: 0, elevator: 0 };
    yokeEnabled = false;
    invertPitch = false;
    sensitivity = 1;
    private readonly raycaster = new Raycaster();
    private readonly point = new Vector2();
    private readonly lookup = new Map<Object3D, CockpitControl>();
    private lookupCockpit: Cockpit | null = null;
    private active: CockpitControl | null = null;
    private looking = false;
    private lastX = 0;
    private lastY = 0;

    constructor(
        canvas: HTMLCanvasElement,
        private readonly host: PointerHost
    ) {
        canvas.addEventListener("pointerdown", (event) => this.down(canvas, event));
        canvas.addEventListener("pointermove", (event) => this.move(canvas, event));
        canvas.addEventListener("pointerup", () => this.release());
        canvas.addEventListener("pointercancel", () => this.release());
        canvas.addEventListener("contextmenu", (event) => event.preventDefault());
        canvas.addEventListener("wheel", (event) => this.wheel(event), { passive: false });
        window.addEventListener("blur", () => this.release());
    }

    release(): void {
        if (this.active?.interaction === "hold") this.send(this.active.onHold?.(false));
        this.active = null;
        this.looking = false;
    }

    private send(action: CockpitAction | null | undefined): void {
        if (action) this.host.action(action);
    }

    private pick(x: number, y: number): CockpitControl | null {
        const cockpit = this.host.cockpit();
        if (!cockpit) return null;
        if (this.lookupCockpit !== cockpit) {
            this.lookupCockpit = cockpit;
            this.lookup.clear();
            for (const control of cockpit.controls) this.lookup.set(control.object, control);
        }
        this.point.set((x / window.innerWidth) * 2 - 1, 1 - (y / window.innerHeight) * 2);
        this.host.camera.updateMatrixWorld();
        this.raycaster.setFromCamera(this.point, this.host.camera);
        const hits = this.raycaster.intersectObjects(
            cockpit.controls.map((control) => control.object),
            true
        );
        let node: Object3D | null = hits[0]?.object ?? null;
        while (node) {
            const control = this.lookup.get(node);
            if (control) return control;
            node = node.parent;
        }
        return null;
    }

    private down(canvas: HTMLCanvasElement, event: PointerEvent): void {
        if (!this.host.enabled()) return;
        canvas.setPointerCapture(event.pointerId);
        this.lastX = event.clientX;
        this.lastY = event.clientY;
        const control = this.pick(event.clientX, event.clientY);
        if (!control) {
            this.looking = !this.yokeEnabled || event.button !== 0;
            return;
        }
        this.active = control;
        const direction = event.button === 2 ? -1 : 1;
        if (control.interaction === "hold") this.send(control.onHold?.(true));
        else if (control.interaction === "click") this.send(control.onStep?.(direction));
    }

    private move(canvas: HTMLCanvasElement, event: PointerEvent): void {
        const x = event.clientX;
        const y = event.clientY;
        const dx = x - this.lastX;
        const dy = y - this.lastY;
        this.lastX = x;
        this.lastY = y;
        if (this.yokeEnabled) {
            const reach =
                (Math.min(window.innerWidth, window.innerHeight) * 0.35) / this.sensitivity;
            this.yoke.aileron = clamp((x - window.innerWidth / 2) / reach, -1, 1);
            const pull = clamp((y - window.innerHeight / 2) / reach, -1, 1);
            this.yoke.elevator = this.invertPitch ? -pull : pull;
        }
        if (!this.host.enabled()) return;
        if (this.active) {
            if (this.active.interaction === "drag") this.send(this.active.onDrag?.(-dy / 220));
            this.host.tooltip(this.active.label, x, y);
        } else if (this.looking) {
            this.host.look(dx, dy);
            this.host.tooltip("", 0, 0);
        } else {
            const control = this.pick(x, y);
            canvas.style.cursor = control ? "pointer" : this.yokeEnabled ? "crosshair" : "grab";
            this.host.tooltip(control?.label ?? "", x, y);
        }
    }

    private wheel(event: WheelEvent): void {
        event.preventDefault();
        if (!this.host.enabled() || event.deltaY === 0) return;
        const direction = event.deltaY < 0 ? 1 : -1;
        const control = this.pick(event.clientX, event.clientY);
        if (!control) this.host.zoom(-direction);
        else if (control.onStep) this.send(control.onStep(direction));
        else this.send(control.onDrag?.(direction * 0.05));
    }
}
