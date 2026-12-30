/** Heads-up overlay: flight data strip, coach line, control position and tooltip. */
import { AIRCRAFT_SPECS } from "../core/aircraft-specs";
import type {
    AircraftSpec,
    AircraftState,
    AutoflightState,
    ControlInputs,
    WeatherSettings,
} from "../core/types";
import { autoflightLine } from "../game/automation";
import type { Message } from "../game/messages";
import { flapField, gearField, powerField, speedBrakeField } from "./hud-fields";
import { element, setText } from "./dom";

const FIELDS = [
    ["speed", "指示空速 节", true],
    ["altitude", "海拔 英尺", true],
    ["height", "离地 英尺", true],
    ["vertical", "升降 英尺/分", true],
    ["heading", "航向 度", true],
    ["power", "油门 · 转速", true],
    ["flaps", "襟翼 度", true],
    ["gear", "起落架", true],
    ["spoiler", "减速板", true],
    ["trim", "配平", false],
    ["brake", "刹车", true],
    ["wind", "风 度/节", false],
    ["load", "过载 g · 最大", true],
    ["mach", "马赫数", true],
] as const;

type FieldId = (typeof FIELDS)[number][0];

export class Hud {
    visible = true;
    /** Pressed the button that turns the hints on or off. */
    onHints: () => void = () => {};
    private hints = true;
    readonly root = element("div");
    private readonly values = new Map<FieldId, HTMLElement>();
    private readonly optional: HTMLElement[] = [];
    private readonly strip = element("div", "strip");
    private readonly warning = element("div", "warning");
    private readonly message = element("div");
    private readonly dot = element("span", "dot");
    private readonly pedal = element("span", "dot");
    private readonly tooltip = element("div", "tooltip");
    private readonly coachBox: HTMLElement;
    private readonly stick: HTMLElement;
    private readonly hint = element("div", "hint");
    private readonly speaker = element("b");
    private readonly speech = element("span");
    private readonly subtitles = element("div", "subtitles", this.speaker, this.speech);
    private readonly hintsButton = element("button", "button hints");
    private hintTimer = 0;
    private highestLoad = 1;
    private spec: AircraftSpec = AIRCRAFT_SPECS.c172;
    private readonly labels = new Map<FieldId, HTMLElement>();
    private readonly autoflight = element("div", "autoflight");
    private readonly pace = element("div", "pace");

    constructor() {
        for (const [id, label, compact] of FIELDS) {
            const value = element("b", "", "0");
            const title = element("small", "", label);
            const gauge = element("div", "gauge", title, value);
            this.labels.set(id, title);
            this.values.set(id, value);
            if (!compact) this.optional.push(gauge);
            this.strip.append(gauge);
        }
        this.coachBox = element(
            "div",
            "coach",
            this.pace,
            this.autoflight,
            this.warning,
            this.message
        );
        this.autoflight.hidden = this.pace.hidden = true;
        this.stick = element(
            "div",
            "stick",
            element("div", "box", this.dot),
            element("div", "pedal", this.pedal)
        );
        this.tooltip.hidden = this.hint.hidden = this.warning.hidden = true;
        this.subtitles.hidden = true;
        this.root.append(
            this.strip,
            this.coachBox,
            this.stick,
            this.hintsButton,
            this.tooltip,
            this.hint,
            this.subtitles
        );
        this.root.hidden = true;
        this.hintsButton.type = "button";
        this.hintsButton.addEventListener("click", () => {
            // Otherwise the space bar would press it again instead of braking.
            this.hintsButton.blur();
            this.onHints();
        });
        this.setAircraft(this.spec);
    }

    setAircraft(spec: AircraftSpec): void {
        this.spec = spec;
        const power = { piston: "转速", turboprop: "扭矩", turbofan: "N1", none: "无" }[
            spec.engineKind
        ];
        this.labels.get("power")!.textContent = `油门 · ${power}`;
        this.labels.get("flaps")!.textContent = spec.id === "c172" ? "襟翼 度" : "襟翼";
        const glider = spec.engineKind === "none";
        this.values.get("power")!.parentElement!.hidden = glider;
        this.values.get("flaps")!.parentElement!.hidden = glider;
        this.labels.get("vertical")!.textContent = glider ? "升降 米/秒" : "升降 英尺/分";
        this.values.get("gear")!.parentElement!.hidden = !spec.retractableGear;
        this.values.get("spoiler")!.parentElement!.hidden = !spec.speedBrake;
        const fighter = spec.flyByWire === "fighter";
        this.values.get("load")!.parentElement!.hidden = !fighter;
        this.values.get("mach")!.parentElement!.hidden = !fighter;
        this.highestLoad = 1;
        this.autoflight.hidden = true;
    }

    setAutoflight(state: AutoflightState | null, goingAround = false): void {
        const active = state && (state.autopilot || state.autothrottle || state.approachArmed);
        this.autoflight.hidden = !this.visible || !active;
        if (state && active) setText(this.autoflight, autoflightLine(state, goingAround));
    }

    /** An empty label hides the note about accelerated time. */
    setPace(label: string): void {
        this.pace.hidden = !label;
        setText(this.pace, label);
    }

    setCompact(compact: boolean): void {
        for (const gauge of this.optional) gauge.hidden = compact;
    }

    toggle(): void {
        this.visible = !this.visible;
        this.strip.hidden = this.stick.hidden = this.message.hidden = !this.visible;
        this.hintsButton.hidden = !this.visible;
    }

    /** Warnings, the autopilot line and subtitles stay either way. */
    setHints(wanted: boolean): void {
        if (this.hints && !wanted) this.hint.hidden = true;
        this.hints = wanted;
        this.message.hidden = !this.visible || !wanted || !this.message.textContent;
        setText(this.hintsButton, wanted ? "关闭提示" : "打开提示");
    }

    setCoach(message: string, warning: string): void {
        setText(this.message, message);
        this.message.hidden = !this.visible || !this.hints || !message;
        setText(this.warning, warning);
        this.warning.hidden = !warning;
    }

    /** The keys worth knowing at the start of a flight. */
    showKeys(text: string): void {
        if (this.hints) this.showHint(text, 10);
    }

    /** Answers something the player did, so it appears with the hints turned off, too. */
    showHint(text: string, seconds = 6): void {
        setText(this.hint, text);
        this.hint.hidden = false;
        this.hintTimer = seconds;
    }

    /** What is being said, or null. */
    setSubtitle(message: Message | null): void {
        this.subtitles.hidden = !message;
        if (!message) return;
        setText(this.speaker, message.speaker);
        setText(this.speech, message.text);
        this.subtitles.dataset.kind = message.kind;
    }

    setTooltip(text: string, x = 0, y = 0): void {
        this.tooltip.hidden = !text;
        if (!text) return;
        setText(this.tooltip, text);
        const rightmost = window.innerWidth - this.tooltip.offsetWidth - 8;
        this.tooltip.style.left = `${Math.max(8, Math.min(x + 14, rightmost))}px`;
        this.tooltip.style.top = `${y + 18}px`;
    }

    updateStick(controls: ControlInputs, delta: number): void {
        this.dot.style.left = `${50 + controls.aileron * 46}%`;
        this.dot.style.top = `${50 + controls.elevator * 46}%`;
        this.pedal.style.left = `${50 + controls.rudder * 46}%`;
        if (this.hintTimer > 0) {
            this.hintTimer -= delta;
            if (this.hintTimer <= 0) this.hint.hidden = true;
        }
    }

    updateData(
        state: AircraftState,
        controls: ControlInputs,
        wind: WeatherSettings,
        vario?: number
    ): void {
        const set = (id: FieldId, text: string) => setText(this.values.get(id)!, text);
        const round = (value: number, step = 1) => String(Math.round(value / step) * step || 0);
        set("speed", round(state.indicatedAirspeed));
        if (this.spec.flyByWire === "fighter") {
            this.highestLoad = Math.max(this.highestLoad, state.loadFactor);
            set("load", `${state.loadFactor.toFixed(1)} · ${this.highestLoad.toFixed(1)}`);
            set("mach", state.mach.toFixed(2));
        }
        set("altitude", round(state.altitude * 3.28084, 10));
        set("height", round(Math.max(0, state.heightAboveGround) * 3.28084));
        if (this.spec.engineKind !== "none") set("vertical", round(state.verticalSpeed, 50));
        else set("vertical", `${(vario ?? 0) > 0.05 ? "+" : ""}${(vario ?? 0).toFixed(1)}`);
        set("heading", String(Math.round(state.heading) % 360 || 360).padStart(3, "0"));
        set("power", powerField(this.spec, state, controls));
        set("flaps", flapField(this.spec, state, controls));
        if (this.spec.retractableGear) set("gear", gearField(state, controls));
        if (this.spec.speedBrake) set("spoiler", speedBrakeField(state, controls));
        const trim = Math.round(controls.elevatorTrim * 100);
        set("trim", trim === 0 ? "中立" : `${trim > 0 ? "抬" : "低"} ${Math.abs(trim)}`);
        const brake = controls.parkingBrake ? "停机" : controls.brakeLeft > 0.1 ? "刹车中" : "松开";
        set("brake", brake);
        set("wind", `${Math.round(wind.windDirection)}/${Math.round(wind.windSpeed)}`);
    }
}
