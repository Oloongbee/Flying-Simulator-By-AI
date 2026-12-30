/** Full-screen chart: choose a destination, follow the route, the flown track and the aircraft. */
import type { Airport, AircraftSpec, AircraftState } from "../core/types";
import { patternSide, pointOnRunway, type RunwayTarget } from "../game/runway";
import type { RouteFlight } from "../route/route-flight";
import { minutesText, runwayText } from "../route/route-text";
import { landingRefusal } from "../route/suitability";
import { CITY_CENTER } from "../world/layout";
import { button, element, setText } from "./dom";

const TRACK_POINTS = 1200;
/** Open sea around the world image; the chart zooms out further when a route needs it. */
const MARGIN = 1.1;
/** Pixels around an airport that belong to it. */
const PICK_RANGE = 24;
const ROUTE_COLOUR = "#e256c8";
const OWN = { colour: "#f2a93b", size: 1 };
const OTHER = { colour: "#ffffff", size: 0.6 };

export interface MapActions {
    /** Both return the reason when the destination is refused. */
    chooseAirport(airport: Airport): string | null;
    choosePoint(east: number, south: number): string | null;
    cancel(): void;
    close(): void;
}

/** What the chart shows about the running flight. */
export interface MapFlight {
    spec: AircraftSpec;
    state: AircraftState;
    target: RunwayTarget;
    route: RouteFlight;
    others: readonly { state: AircraftState }[];
}

export class MapOverlay {
    readonly root = element("div", "map");
    private readonly canvas = element("canvas");
    private readonly track = new Float32Array(TRACK_POINTS * 2);
    private count = 0;
    private next = 0;
    private lastSample = 0;
    private image: HTMLCanvasElement | null = null;
    /** Metres across the world image, and across the chart now shown. */
    private imageExtent = 1;
    private extent = 1;
    private airports: Airport[] = [];
    private readonly list = element("div", "places");
    private readonly entries = new Map<string, { node: HTMLButtonElement; note: HTMLElement }>();
    private readonly summary = element("p", "summary");
    private readonly advice = element("p", "subtitle");
    private readonly cancelButton: HTMLButtonElement;
    private refusal = "";

    constructor(private readonly actions: MapActions) {
        this.cancelButton = button("取消航线", () => {
            this.refusal = "";
            actions.cancel();
        });
        const panel = element(
            "div",
            "route",
            element("h2", "", "目的地"),
            this.list,
            this.summary,
            this.advice,
            element(
                "div",
                "row",
                this.cancelButton,
                button("关闭地图（N）", () => actions.close())
            )
        );
        this.root.append(this.canvas, panel);
        this.root.hidden = true;
        // The space bar brakes; it must not press the button clicked last.
        this.root.addEventListener("mousedown", (event) => event.preventDefault());
        this.canvas.addEventListener("click", (event) => this.pick(event));
    }

    setWorld(image: HTMLCanvasElement, extent: number, airports: Airport[]): void {
        this.image = image;
        this.imageExtent = extent;
        this.extent = extent * MARGIN;
        this.airports = airports;
        for (const airport of airports) {
            const note = element("span", "", "");
            const node = button("", () => this.choose(airport), "card");
            node.append(element("strong", "", airport.name), note);
            this.entries.set(airport.id, { node, note });
            this.list.append(node);
        }
    }

    clearTrack(): void {
        this.count = this.next = this.lastSample = 0;
        this.refusal = "";
    }

    record(state: AircraftState): void {
        if (state.time - this.lastSample < 1) return;
        this.lastSample = state.time;
        this.track[this.next * 2] = state.position.x;
        this.track[this.next * 2 + 1] = state.position.z;
        this.next = (this.next + 1) % TRACK_POINTS;
        this.count = Math.min(TRACK_POINTS, this.count + 1);
    }

    private choose(airport: Airport): void {
        const reason = this.actions.chooseAirport(airport);
        this.refusal = reason ? `不能去${airport.name}：${reason}` : "";
    }

    private pick(event: MouseEvent): void {
        const box = this.canvas.getBoundingClientRect();
        const metres = this.extent / box.width;
        const east = (event.clientX - box.left - box.width / 2) * metres;
        const south = (event.clientY - box.top - box.height / 2) * metres;
        const near = this.airports.find(
            ({ center }) => Math.hypot(center.x - east, center.z - south) < PICK_RANGE * metres
        );
        if (near) this.choose(near);
        else this.refusal = this.actions.choosePoint(east, south) ?? "";
    }

    draw(flight: MapFlight): void {
        this.describe(flight);
        const { state, target, route, others } = flight;
        const room = Math.min(window.innerWidth - 340, window.innerHeight - 40);
        const size = Math.round(Math.max(260, room));
        const density = Math.min(2, window.devicePixelRatio);
        const pixels = Math.round(size * density);
        if (this.canvas.width !== pixels) {
            this.canvas.width = this.canvas.height = pixels;
            this.canvas.style.width = this.canvas.style.height = `${size}px`;
        }
        const context = this.canvas.getContext("2d");
        if (!context || !this.image) return;
        context.setTransform(density, 0, 0, density, 0, 0);
        this.extent = this.extentFor(route);
        const scale = size / this.extent;
        const x = (east: number) => size / 2 + east * scale;
        const y = (south: number) => size / 2 + south * scale;
        context.fillStyle = "rgb(54, 92, 126)";
        context.fillRect(0, 0, size, size);
        const inner = this.imageExtent * scale;
        context.drawImage(this.image, (size - inner) / 2, (size - inner) / 2, inner, inner);
        context.lineJoin = "round";
        if (route.route) this.drawRoute(context, route, x, y);
        else if (!route.destination) this.drawPattern(context, target, x, y);
        this.drawPlaces(context, flight, x, y);
        this.drawTrack(context, x, y);
        for (const other of others) this.drawAircraft(context, other.state, x, y, OTHER);
        this.drawAircraft(context, state, x, y, OWN);
    }

    private extentFor({ route }: RouteFlight): number {
        let reach = (this.imageExtent * MARGIN) / 2;
        for (const { east, south } of route?.points ?? []) {
            reach = Math.max(reach, Math.abs(east) + 1200, Math.abs(south) + 1200);
        }
        return reach * 2;
    }

    private drawPattern(
        context: CanvasRenderingContext2D,
        target: RunwayTarget,
        x: (east: number) => number,
        y: (south: number) => number
    ): void {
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
    }

    private drawRoute(
        context: CanvasRenderingContext2D,
        { route, tracker }: RouteFlight,
        x: (east: number) => number,
        y: (south: number) => number
    ): void {
        if (!route || !tracker) return;
        const ahead = route.points.filter((point) => point.distance >= tracker.flown);
        for (const [colour, width] of [
            ["rgba(12, 14, 15, 0.75)", 5],
            [ROUTE_COLOUR, 2.5],
        ] as const) {
            context.strokeStyle = colour;
            context.lineWidth = width;
            context.beginPath();
            for (const point of ahead) context.lineTo(x(point.east), y(point.south));
            context.stroke();
        }
        if (route.target) return;
        const place = route.points[route.points.length - 1];
        context.beginPath();
        context.arc(x(place.east), y(place.south), 7, 0, Math.PI * 2);
        context.stroke();
    }

    private drawPlaces(
        context: CanvasRenderingContext2D,
        { spec, route }: MapFlight,
        x: (east: number) => number,
        y: (south: number) => number
    ): void {
        for (const airport of this.airports) {
            const chosen = route.name === airport.name;
            const open = !landingRefusal(spec, airport) && spec.engineKind !== "none";
            context.strokeStyle = chosen
                ? ROUTE_COLOUR
                : open
                  ? "#ffffff"
                  : "rgba(20, 24, 26, 0.6)";
            context.lineWidth = chosen ? 3 : 1.8;
            context.beginPath();
            context.arc(x(airport.center.x), y(airport.center.z), 13, 0, Math.PI * 2);
            context.stroke();
            label(context, airport.name, x(airport.center.x), y(airport.center.z) - 24);
        }
        label(context, "青屿城", x(CITY_CENTER.east), y(CITY_CENTER.south) - 14);
    }

    private drawTrack(
        context: CanvasRenderingContext2D,
        x: (east: number) => number,
        y: (south: number) => number
    ): void {
        context.strokeStyle = "#ffffff";
        context.lineWidth = 1.5;
        context.beginPath();
        for (let i = 0; i < this.count; i++) {
            const index = (this.next - this.count + i + TRACK_POINTS) % TRACK_POINTS;
            context.lineTo(x(this.track[index * 2]), y(this.track[index * 2 + 1]));
        }
        context.stroke();
    }

    private drawAircraft(
        context: CanvasRenderingContext2D,
        state: AircraftState,
        x: (east: number) => number,
        y: (south: number) => number,
        { colour, size }: typeof OWN
    ): void {
        context.save();
        context.translate(x(state.position.x), y(state.position.z));
        context.rotate((state.heading * Math.PI) / 180);
        context.scale(size, size);
        context.lineWidth = 3;
        context.strokeStyle = "#0c0e0f";
        context.fillStyle = colour;
        context.beginPath();
        context.moveTo(0, -11);
        context.lineTo(7, 9);
        context.lineTo(0, 4);
        context.lineTo(-7, 9);
        context.closePath();
        context.stroke();
        context.fill();
        context.restore();
    }

    /** The panel beside the chart. */
    private describe({ spec, route, state }: MapFlight): void {
        const glider = spec.engineKind === "none";
        for (const airport of this.airports) {
            const { node, note } = this.entries.get(airport.id)!;
            const refused = glider ? "滑翔机不能设目的地" : landingRefusal(spec, airport);
            setText(note, refused ?? `跑道 ${airport.runwayLength} 米`);
            node.classList.toggle("selected", route.name === airport.name);
            node.classList.toggle("refused", refused !== null);
        }
        this.cancelButton.disabled = !route.destination;
        setText(this.summary, this.refusal || this.summaryText(route));
        this.summary.classList.toggle("refused", !!this.refusal);
        setText(this.advice, adviceText(spec, route, state));
    }

    private summaryText(route: RouteFlight): string {
        if (!route.destination) return "点一座机场，或地图上的任意位置";
        if (!route.route) return route.problem;
        if (route.stage === "circling") return "已到选定的地点，正在绕圈";
        const cruise = Math.round(route.route.cruise / 0.3048 / 100) * 100;
        const miles = route.milesLeft.toFixed(1);
        return `去${runwayText(route)}：剩 ${miles} 海里，${minutesText(route.secondsLeft)}，巡航高度 ${cruise} 英尺`;
    }
}

function label(context: CanvasRenderingContext2D, text: string, x: number, y: number): void {
    context.font = "600 13px sans-serif";
    context.textAlign = "center";
    context.textBaseline = "middle";
    context.lineWidth = 3.5;
    context.strokeStyle = "rgba(12, 14, 15, 0.8)";
    context.strokeText(text, x, y);
    context.fillStyle = "#ffffff";
    context.fillText(text, x, y);
}

function adviceText(spec: AircraftSpec, route: RouteFlight, state: AircraftState): string {
    if (spec.engineKind === "none") return "";
    if (!spec.autoflight) return "这架飞机没有自动驾驶：地图画出航线，按提示的航向和高度自己飞";
    if (route.stage === "rollout") return "已接地，正在自动刹车";
    if (route.following) return "正在自动飞行。随时可以改目的地；按 Z 接管";
    if (state.onGround) return "起飞由你操纵；离地 100 英尺后按 Z，飞机自动飞过去并降落";
    if (route.destination) return "按 Z，飞机自动飞过去并降落";
    return "选好后按 Z，飞机自动飞过去；机场会自动降落，其他位置会绕圈等你";
}
