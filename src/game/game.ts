/** Main loop and wiring between the session, views, input, audio and interface. */
import { AIRCRAFT_SPECS } from "../core/aircraft-specs";
import type { AircraftId, ControlInputs, ViewMode, World } from "../core/types";
import { AirlineDesk } from "../airline/desk";
import { GameAudio, type AudioListenerInfo } from "../audio/audio";
import { GamepadInput } from "../input/gamepad";
import { Keyboard } from "../input/keyboard";
import { PointerInput } from "../input/pointer";
import { element } from "../ui/dom";
import { LoadingNote } from "../ui/loading-note";
import { Hud } from "../ui/hud";
import { MapOverlay } from "../ui/map";
import { Menus } from "../ui/menus";
import { NO_KEYS } from "./cabin-walk";
import { CameraRig } from "./camera";
import { Captain } from "./captain";
import { GreyOut } from "./grey-out";
import { isLight } from "./aircraft-profile";
import { FlightAlerts } from "./flight-alerts";
import { pressKey, pressPad } from "./game-keys";
import type { Report } from "./reports";
import { GuidanceFrames } from "./guidance";
import type { FlightScene } from "./scene";
import { buildScenario, type ScenarioId, type ScenarioOptions } from "./scenarios";
import { CableView } from "./glider-cable";
import { GLIDER_CRASH_MESSAGES } from "./glider-cards";
import { CRASH_MESSAGES, Session } from "./session";
import { setCloudAnchors } from "../world/clouds-anchors";
import { loadSettings, saveSettings } from "./settings";
import { Surroundings } from "./surroundings";
import { TimeWarp } from "./time-warp";
import { WorldSync } from "./world-sync";

const STEP = 1 / 60;
const VIEW_NAMES = {
    cockpit: "驾驶舱",
    cabin: "客舱",
    chase: "尾随",
    tower: "塔台",
    flyby: "飞越",
};

export class Game {
    readonly settings = loadSettings();
    session!: Session;
    flying = false;
    paused = false;
    private manualClock = false;
    private mapOpen = false;
    private crashShown = false;
    private accumulator = 0;
    private previousTime = 0;
    private hudTimer = 0;
    private scenarioId: ScenarioId = "takeoff";
    private options: ScenarioOptions | null = null;
    readonly rig = new CameraRig();
    readonly captain: Captain;
    readonly warp = new TimeWarp();
    private readonly keyboard = new Keyboard();
    private readonly gamepad = new GamepadInput();
    readonly audio = new GameAudio();
    readonly hud = new Hud();
    private readonly map: MapOverlay;
    private readonly guidance = new GuidanceFrames();
    private readonly cable = new CableView();
    private readonly alerts = new FlightAlerts();
    private readonly loadingNote = new LoadingNote();
    private readonly white = element("div", "white");
    private readonly greyOut = new GreyOut();
    readonly menus: Menus;
    readonly pointer: PointerInput;
    readonly airline: AirlineDesk;
    private readonly worldSync = new WorldSync();
    private readonly surroundings: Surroundings;
    private readonly listener: AudioListenerInfo = {
        inside: true,
        distance: 0,
        recedingSpeed: 0,
        cabin: null,
        facing: 1,
    };

    constructor(
        canvas: HTMLCanvasElement,
        root: HTMLElement,
        private readonly scene: FlightScene,
        private readonly world: World
    ) {
        this.captain = new Captain(scene, this.rig);
        this.surroundings = new Surroundings(world, this.audio, this.hud);
        this.menus = new Menus(this.settings, {
            start: (id) => this.withAircraft(this.settings.aircraft, () => this.startScenario(id)),
            openAirline: () => this.airline.open(),
            aircraftChanged: () => this.showMainMenu(),
            resume: () => this.setPaused(false),
            restart: () => this.restart(),
            quit: () => this.airline.dismiss() || this.showMainMenu(),
            settingsChanged: () => this.applySettings(),
        });
        this.airline = new AirlineDesk(this, world);
        this.map = new MapOverlay({
            chooseAirport: (airport) => this.session.route.setAirport(airport, this.session.state),
            choosePoint: (east, south) =>
                this.session.route.setPoint({ east, south }, this.session.state),
            cancel: () => this.session.route.clear(this.session.state),
            close: () => this.toggleMap(),
        });
        root.append(
            this.white,
            this.greyOut.root,
            this.hud.root,
            this.map.root,
            this.menus.root,
            this.loadingNote.root
        );
        this.map.setWorld(world.mapCanvas, world.mapExtent, world.airports);
        world.scene.add(this.guidance.group, this.cable.group);
        this.pointer = new PointerInput(canvas, {
            enabled: () => this.flying && !this.paused && this.menus.current === "none",
            cockpit: () => (this.rig.view === "cockpit" ? this.scene.cockpit : null),
            camera: this.rig.body,
            action: (action) => {
                this.session.applyAction(action);
                this.audio.click();
            },
            look: (dx, dy) => this.rig.drag(dx, dy, this.settings.mouseSensitivity),
            zoom: (steps) => this.rig.wheel(steps),
            tooltip: (text, x, y) => this.hud.setTooltip(text, x, y),
        });
        this.hud.onHints = () => {
            this.settings.hints = !this.settings.hints;
            this.hud.setHints(this.settings.hints);
            saveSettings(this.settings);
        };
        this.keyboard.onPress = (code) => pressKey(this, code);
        this.gamepad.onCommand = (command) => pressPad(this, command);
        window.addEventListener("resize", () => this.resize());
        document.addEventListener("visibilitychange", () => {
            if (document.hidden && this.flying && !this.manualClock) this.setPaused(true);
        });
        this.resize();
        this.applySettings();
        this.showMainMenu();
        this.scene.renderer.setAnimationLoop((time) => this.frame(time));
    }

    private applySettings(): void {
        saveSettings(this.settings);
        this.audio.setVolume(this.settings.volume);
        this.hud.setHints(this.settings.hints);
        this.guidanceWanted();
        this.pointer.sensitivity = this.settings.mouseSensitivity;
        this.pointer.invertPitch = this.settings.invertPitch;
        this.scene.setQuality(this.settings.quality);
        // The menu backdrop follows the chosen time of day.
        if (!this.flying) {
            this.world.setTimeOfDay(this.settings.timeOfDay);
            this.world.setSky(this.settings.sky);
        }
    }

    private resize(): void {
        this.rig.resize(window.innerWidth / window.innerHeight);
        this.scene.resize();
    }

    private guidanceWanted(): void {
        if (!this.flying) return;
        const { setup } = this.session;
        this.guidance.group.visible =
            this.settings.guidanceFrames &&
            // A glider does not fly a 3 degree glide slope.
            !this.session.glider &&
            // The frames would show where the runway is.
            setup.definition.id !== "lowVisibility" &&
            (setup.definition.plan === "approach" || setup.definition.plan === "autoland") &&
            setup.difficulty !== "realistic";
    }

    /** Shows a short indicator while the models of another aircraft are built. */
    withAircraft(id: AircraftId, action: () => void): void {
        if (this.scene.has(id)) {
            action();
            return;
        }
        this.loadingNote.during("正在装配飞机…", action);
    }

    showMainMenu(): void {
        this.airline.leave();
        this.withAircraft(this.settings.aircraft, () => {
            this.showBackdrop("takeoff", this.currentOptions());
            this.menus.showMain();
        });
    }

    /** A parked aircraft behind a menu. */
    showBackdrop(id: ScenarioId, options: ScenarioOptions): void {
        this.flying = false;
        this.paused = false;
        this.manualClock = false;
        this.options = null;
        this.load(id, options);
        this.keyboard.active = false;
        this.hud.root.hidden = true;
        this.map.root.hidden = true;
        this.mapOpen = false;
        this.guidance.group.visible = false;
        this.audio.setPaused(true);
    }

    currentOptions(): ScenarioOptions {
        const { difficulty, timeOfDay, weather, sky, aircraft } = this.settings;
        return { difficulty, timeOfDay, weather: { ...weather }, sky: { ...sky }, aircraft };
    }

    private load(id: ScenarioId, options: ScenarioOptions): void {
        if (this.captain.walking) this.setView("cockpit");
        const setup = buildScenario(id, options);
        this.world.setTimeOfDay(setup.timeOfDay);
        this.world.setSky(setup.sky);
        this.audio.setSky(setup.sky);
        if (!this.scene.has(setup.aircraft)) {
            this.pointer.release();
            this.scene.setAircraft(setup.aircraft);
        }
        const spec = AIRCRAFT_SPECS[setup.aircraft];
        this.session = new Session(this.world, setup, {
            onTouchdown: (sinkRate) => this.audio.touchdown(sinkRate),
            onNotice: (text) => this.hud.showHint(text, 4),
            onTargetChanged: (target) => this.guidance.place(target, spec),
        });
        setCloudAnchors(this.session.glider?.clouds ?? null);
        this.rig.setAircraft(spec);
        this.audio.setAircraft(spec);
        this.hud.setAircraft(spec);
        this.alerts.reset(this.session);
        this.surroundings.reset(this.session, this.settings.traffic && this.flying);
        this.accumulator = 0;
        this.warp.reset();
        this.greyOut.reset();
        this.crashShown = false;
        this.map.clearTrack();
    }

    startScenario(id: ScenarioId, overrides: Partial<ScenarioOptions> = {}): void {
        this.airline.leave();
        this.scenarioId = id;
        this.options = { ...this.currentOptions(), ...overrides };
        this.flying = true;
        this.load(id, this.options);
        const { setup } = this.session;
        this.manualClock = false;
        this.pointer.release();
        this.keyboard.clear();
        this.rig.reset();
        this.guidance.place(setup.target, this.session.spec);
        this.guidanceWanted();
        this.hud.root.hidden = false;
        this.hud.setCompact(this.rig.view === "cockpit");
        const extra = this.session.glider
            ? "　回车 绞盘起飞/脱钩　U F R 减速板"
            : isLight(this.session.spec)
              ? ""
              : "　J 起落架　Z 自动驾驶";
        this.hud.showKeys(`P 暂停和操作说明　C 切换视角　N 地图和目的地　H 平视信息${extra}`);
        this.setPaused(false);
        // Drop focus from the menu button so Space brakes instead of clicking it.
        (document.activeElement as HTMLElement | null)?.blur();
    }

    restart(): void {
        if (this.airline.flight) {
            this.hud.showHint("经营模式里一班只能飞一次；要放弃请按 P", 4);
            return;
        }
        this.startScenario(this.scenarioId, this.options ?? {});
    }

    toggleMap(): void {
        this.mapOpen = !this.mapOpen;
        this.map.root.hidden = !this.mapOpen;
    }

    setView(view: ViewMode): void {
        if (view === "cabin" && !this.captain.walking) {
            const reason = this.captain.standUp(this.session);
            if (reason) {
                this.hud.showHint(reason, 4);
                return;
            }
        }
        this.captain.viewChanged(view);
        this.rig.setView(view);
        this.hud.setCompact(view === "cockpit");
        this.hud.setTooltip("");
        this.hud.showHint(`视角：${VIEW_NAMES[view]}`, 2);
    }

    setPaused(paused: boolean): void {
        if (!this.flying || (!paused && this.airline.putAway())) return;
        this.paused = paused;
        this.keyboard.active = !paused;
        this.keyboard.clear();
        this.pointer.release();
        this.audio.setPaused(paused);
        if (!paused) {
            this.manualClock = false;
            this.menus.hide();
            return;
        }
        this.hud.setTooltip("");
        const { tracker, state } = this.session;
        const landed = tracker.landed && !tracker.delivered && !this.airline.flight;
        if (landed && state.onGround) this.showLanding();
        else this.menus.showPause();
    }

    private showLanding(): void {
        const report = this.session.landingCard();
        if (!report) return;
        this.session.tracker.delivered = true;
        this.showReport(report);
    }

    private showReport(report: Report): void {
        this.halt();
        this.audio.setPaused(true);
        this.menus.showReport(report);
    }

    /** Stops the clock under a result card. */
    halt(): void {
        this.paused = true;
        this.keyboard.active = false;
        this.keyboard.clear();
        this.pointer.release();
    }

    /** Advances the simulation without waiting for real time (automated tests). */
    step(seconds: number): void {
        if (!this.flying) return;
        this.manualClock = true;
        const count = Math.round(seconds / STEP);
        for (let i = 0; i < count; i++) this.tick(1);
        this.present(Math.min(seconds, 0.1), true);
    }

    /** One step of real time, during which the flight advances by `pace` steps. */
    private tick(pace: number): void {
        const session = this.session;
        const pad = this.gamepad.poll();
        const { walking } = this.captain;
        session.pilot.mouseYoke = this.pointer.yokeEnabled && !walking ? this.pointer.yoke : null;
        // Nobody touches the controls while the captain is on foot.
        const keys = walking ? NO_KEYS : this.keyboard;
        const started = performance.now();
        let steps = 0;
        while (steps < pace) {
            session.tick(STEP, keys, walking ? null : pad, pace);
            this.surroundings.tick(session, STEP);
            this.airline.flight?.tick(STEP);
            steps += 1;
            const reason = this.warp.check(session);
            if (!reason) continue;
            this.hud.showHint(reason, 4);
            break;
        }
        this.warp.measure(performance.now() - started, steps);
        this.captain.tick(STEP, this.keyboard);
        this.map.record(session.state);
    }

    private frame(time: number): void {
        const raw = this.previousTime ? (time - this.previousTime) / 1000 : 0;
        this.previousTime = time;
        const delta = Math.min(0.1, Math.max(0, raw));
        const running = this.flying && !this.paused && !this.manualClock;
        if (running) {
            this.accumulator = Math.min(0.25, this.accumulator + delta);
            while (this.accumulator >= STEP) {
                this.tick(this.warp.pace);
                this.accumulator -= STEP;
            }
            this.scene.adapt(raw);
        }
        this.present(delta, running || !this.flying);
    }

    private present(delta: number, animate: boolean): void {
        const { session, rig, world } = this;
        const state = session.state;
        const { weather, target } = session.setup;
        const step = animate ? delta : 0;
        this.scene.updateAircraft(state, session.surfaceControls, step);
        if (this.flying) {
            const eye = this.captain.eyePosition;
            rig.update(state, eye, target.airport, world.sampler, weather.turbulence, delta);
        } else {
            rig.orbit(state.position, delta);
        }
        const inside = this.flying && (rig.view === "cockpit" || rig.view === "cabin");
        if (inside) {
            this.scene.cockpit.update({
                spec: session.spec,
                autoflight: session.autoflight.state,
                state,
                controls: session.controls,
                instruments: session.instruments,
                navigation: session.navigation,
                lighting: world.lighting,
                delta: step,
                airports: world.airports,
                route: session.route.route?.points ?? null,
            });
        }
        this.worldSync.update(this.world, this.session, this.rig, step);
        this.guidance.update(state.position);
        this.cable.update(state, session.glider?.winch ?? null);
        this.surroundings.draw(rig, step);
        this.scene.render(rig, this.flying ? rig.view : "menu");
        // Cloud whitens the windows, not the inside of the cabin.
        const cloud = rig.view === "cabin" ? 0 : world.cloudDensityAt(rig.world.position);
        this.white.style.opacity = String(cloud * 0.92);
        const feltHere = this.flying && session.spec.flyByWire === "fighter";
        this.greyOut.update(feltHere ? state.loadFactor : 1, step);
        if (!this.flying) return;

        this.listener.inside = inside;
        this.listener.distance = rig.world.position.distanceTo(state.position);
        this.listener.recedingSpeed = rig.view === "flyby" ? rig.recedingSpeed : 0;
        this.listener.cabin = rig.view === "cabin" ? this.captain.soundPlace : null;
        this.listener.facing = Math.cos(rig.gaze.yaw);
        const surface = world.sampler.surfaceAt(state.position.x, state.position.z);
        const braking = Math.max(session.controls.brakeLeft, session.controls.brakeRight);
        const climb = session.glider?.vario.value ?? null;
        this.audio.update(state, surface, braking, this.listener, delta, climb);
        if (!this.paused) {
            const voice = this.settings.voiceCallouts;
            this.alerts.update(session, this.audio, this.hud, voice);
            this.surroundings.speak(rig, delta, voice);
        }
        this.updateOverlay(delta);
        if (!this.paused) this.checkOutcome();
    }

    private updateOverlay(delta: number): void {
        const { state, controls, setup, autoflight, spec } = this.session;
        const coaching = this.captain.coaching(this.session);
        this.hud.updateStick(controls, delta);
        this.hudTimer -= delta;
        if (this.hudTimer > 0) return;
        this.hudTimer = 0.08;
        this.hud.updateData(state, controls, setup.weather, this.session.glider?.vario.value);
        this.hud.setAutoflight(spec.autoflight ? autoflight.state : null, autoflight.goingAround);
        this.hud.setCoach(coaching.message, coaching.warning);
        this.hud.setPace([this.airline.label, this.warp.label].filter(Boolean).join("　"));
        const { route } = this.session;
        const { others } = this.surroundings;
        if (this.mapOpen) this.map.draw({ spec, state, target: setup.target, route, others });
    }

    private checkOutcome(): void {
        const { state, tracker } = this.session;
        const { airline } = this;
        const card = state.crashed || airline.flight ? null : this.session.takeReport();
        if (card) {
            this.showReport(card);
        } else if (state.crashed) {
            if (this.crashShown) return;
            this.crashShown = true;
            this.halt();
            this.audio.crash();
            const glider = this.session.glider ? GLIDER_CRASH_MESSAGES[state.crashed] : null;
            const message = glider ?? CRASH_MESSAGES[state.crashed];
            // Let the impact sound before the audio context is suspended.
            setTimeout(() => this.crashShown && this.audio.setPaused(true), 1800);
            if (!airline.crashed(message)) this.menus.showCrash(message);
        } else if (airline.flight) {
            airline.check();
        } else if (
            tracker.landed &&
            !tracker.delivered &&
            state.onGround &&
            state.groundSpeed < 10 &&
            // The automatic braking ends at a standstill.
            this.session.route.stage !== "rollout"
        ) {
            this.showLanding();
        }
    }

    get controls(): ControlInputs {
        return this.session.controls;
    }
}
