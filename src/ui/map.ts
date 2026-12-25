/** Full-screen map with the aircraft, flown track and traffic pattern. Airport names are part of the map image. */
import type { AircraftState } from "../core/types";
import { patternSide, pointOnRunway, type RunwayTarget } from "../game/runway";
import { element } from "./dom";

const TRACK_POINTS = 1200;

export class MapOverlay {
    readonly root = element("div", "map");
    private readonly canvas = element("canvas");
    private readonly track = new Float32Array(TRACK_POINTS * 2);
    private count = 0;
    private next = 0;
    private lastSample = 0;
    private image: HTMLCanvasElement | null = null;
    private extent = 1;

    constructor() {
        this.root.append(this.canvas);
        this.root.hidden = true;
    }

    setWorld(image: HTMLCanvasElement, extent: number): void {
        this.image = image;
        this.extent = extent;
    }

    clearTrack(): void {
        this.count = this.next = this.lastSample = 0;
    }

    record(state: AircraftState): void {
        if (state.time - this.lastSample < 1) return;
        this.lastSample = state.time;
        this.track[this.next * 2] = state.position.x;
        this.track[this.next * 2 + 1] = state.position.z;
        this.next = (this.next + 1) % TRACK_POINTS;
        this.count = Math.min(TRACK_POINTS, this.count + 1);
    }

    draw(state: AircraftState, target: RunwayTarget): void {
        const size = Math.round(Math.min(window.innerWidth, window.innerHeight) - 40);
        if (this.canvas.width !== size) this.canvas.width = this.canvas.height = size;
        const context = this.canvas.getContext("2d");
        if (!context || !this.image) return;
        const scale = size / this.extent;
        const x = (east: number) => size / 2 + east * scale;
        const y = (south: number) => size / 2 + south * scale;
        context.drawImage(this.image, 0, 0, size, size);

        context.strokeStyle = "#f2a93b";
        context.lineWidth = 1.5;
        context.setLineDash([5, 4]);
        context.beginPath();
        const side = patternSide(target) * 1100;
        const length = target.airport.runwayLength;
        const corners = [
            [-900, 0],
            [length + 700, 0],
            [length + 700, side],
            [-900, side],
        ];
        for (const [along, cross] of corners) {
            const point = pointOnRunway(target.end, along, cross, 0);
            context.lineTo(x(point.x), y(point.z));
        }
        context.closePath();
        context.stroke();
        context.setLineDash([]);

        context.strokeStyle = "#ffffff";
        context.beginPath();
        for (let i = 0; i < this.count; i++) {
            const index = (this.next - this.count + i + TRACK_POINTS) % TRACK_POINTS;
            context.lineTo(x(this.track[index * 2]), y(this.track[index * 2 + 1]));
        }
        context.stroke();

        context.font = "600 14px system-ui, sans-serif";
        context.textAlign = "center";
        context.lineWidth = 3;
        context.strokeStyle = "#0c0e0f";
        context.fillStyle = "#ece6d8";

        context.save();
        context.translate(x(state.position.x), y(state.position.z));
        context.rotate((state.heading * Math.PI) / 180);
        context.fillStyle = "#f2a93b";
        context.beginPath();
        context.moveTo(0, -11);
        context.lineTo(7, 9);
        context.lineTo(0, 4);
        context.lineTo(-7, 9);
        context.closePath();
        context.fill();
        context.stroke();
        context.restore();
        context.fillText("北 ↑　按 N 关闭", size / 2, 22);
    }
}
