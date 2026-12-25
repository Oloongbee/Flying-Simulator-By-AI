/** Contract of the cockpit screens (glass cockpit). Screens are canvases used as textures. */
import type { CanvasTexture } from "three";
import type { CockpitUpdate } from "../../core/types";

export type DisplayStyle = "airbus" | "boeing" | "proline";

export interface CockpitDisplay {
    texture: CanvasTexture;
    /** Width divided by height of the visible picture. */
    aspect: number;
    /** Redraws at the display's own refresh rate; cheap to call every frame. */
    update(update: CockpitUpdate): void;
}

export interface DisplayOptions {
    style: DisplayStyle;
    mapCanvas: HTMLCanvasElement;
    mapExtent: number;
}
