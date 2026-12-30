/** One flight: physics, pilot controls, assists, autoflight, coach and assessment. No DOM. */
import { Autoflight } from "../autoflight/autoflight";
import { FlightControlLaws } from "../autoflight/flight-control-laws";
import { AIRCRAFT_SPECS } from "../core/aircraft-specs";
import type {
    AircraftSpec,
    AutoflightCommand,
    CockpitAction,
    ControlInputs,
    CrashReason,
    InstrumentSettings,
    NavigationState,
    World,
} from "../core/types";
import { Assists } from "../input/assists";
import type { PadReading } from "../input/gamepad";
import { KeyRepeat } from "../input/key-repeat";
import { Pilot, type KeySource } from "../input/pilot";
import { createDefaultControls, FlightModel } from "../physics/flight-model";
import { withLift } from "../physics/thermals";
import { createWindField } from "../physics/wind";
import { isLight, throttleFor, type ThrottleModel } from "./aircraft-profile";
import { autopilotAdjustment, engageAutomation } from "./automation";
import { Coach, type CoachOutput } from "./coach";
import { createCoachInput, readCoachInput } from "./coach-input";
import { healthyEnginesRunning, RudderHelp } from "./failures";
import { GliderFlight, thermalsFor } from "./glider-flight";
import { Incident } from "./incident";
import type { KeyResult } from "./key-actions";
import { routeCoaching } from "../route/route-text";
import { RouteFlight } from "../route/route-flight";
import { createNavigationState, updateNavigation } from "./navigation";
import type { Report } from "./reports";
import { FEET_PER_METRE, lineUpDistance, pointOnRunway, type RunwayTarget } from "./runway";
import type { ScenarioSetup } from "./scenarios";
import { LandingTracker } from "./scoring";
import { startControls } from "./start-controls";

export const CRASH_MESSAGES: Record<CrashReason, string> = {
    hardLanding: "接地太重，起落架撑不住了。接地前要收油门并拉平。",
    wingStrike: "翼尖或机身擦地。低空时坡度要小。",
    propellerStrike: "螺旋桨打地。接地时保持机头略高，不要推杆。",
    terrain: "撞上了地面。注意高度和地形。",
    water: "掉进了水里。",
    obstacle: "撞上了建筑或树木。",
    collision: "撞上了另一架飞机。滑行和进近时留意周围的飞机，听塔台的指令。",
    overstress: "过载超限，机体解体。拉起时要柔和。",
    overspeed: "超过极限速度，机体解体。俯冲时先收油门。",
};

/** Stick deflection that takes control back from the autopilot. */
const OVERRIDE_STICK = 0.35;

export interface SessionEvents {
    onTouchdown(sinkRate: number): void;
    onNotice?(text: string): void;
    onTargetChanged?(target: RunwayTarget): void;
}

export class Session {
    readonly spec: AircraftSpec;
    readonly model: FlightModel;
    /** What the pilot (or autopilot) holds; shown by the cockpit and the HUD. */
    readonly controls: ControlInputs;
    /** Surface commands behind the flight control laws; goes to physics and the exterior. */
    readonly surfaceControls: ControlInputs = createDefaultControls();
    readonly pilot: Pilot;
    readonly autoflight: Autoflight;
    readonly navigation: NavigationState = createNavigationState();
    readonly instruments: InstrumentSettings;
    readonly tracker: LandingTracker;
    readonly coach: Coach;
    readonly incident: Incident;
    /** Winch, variometer and exercises; null for powered aircraft. */
    readonly glider: GliderFlight | null;
    /** The destination chosen on the map and the way there. */
    readonly route: RouteFlight;
    private readonly rudderHelp: RudderHelp;
    coaching: CoachOutput = { phase: "lineUp", message: "", warning: "" };
    override: Partial<ControlInputs> | null = null;
    private readonly laws: FlightControlLaws;
    private readonly assists = new Assists();
    private readonly repeat = new KeyRepeat();
    private readonly coachInput = createCoachInput();
    private elapsed = 0;

    constructor(
        world: World,
        readonly setup: ScenarioSetup,
        private readonly events: SessionEvents
    ) {
        const { start, weather, difficulty, aircraft } = setup;
        const spec = (this.spec = AIRCRAFT_SPECS[aircraft]);
        const allowStructuralFailure = difficulty !== "beginner";
        const thermals = spec.engineKind === "none" ? thermalsFor(setup) : null;
        const still = createWindField(weather);
        const wind = thermals ? withLift(still, world.sampler, thermals) : still;
        this.model = new FlightModel(
            world.sampler,
            wind,
            isLight(spec)
                ? { allowStructuralFailure }
                : { aircraft, massKg: spec.typicalMass, allowStructuralFailure }
        );
        let throttle = 0;
        if (start.kind === "air") {
            throttle =
                start.throttle ??
                throttleFor(this.model as ThrottleModel, spec, {
                    ...start,
                    altitude: start.position.y,
                });
        }
        // A glider has no throttle to solve for.
        if (spec.engineKind === "none") throttle = 0;
        const initial = startControls(setup, throttle);
        this.controls = createDefaultControls();
        this.pilot = new Pilot(createDefaultControls(), spec);
        this.pilot.reset(initial);
        this.copy(initial, this.controls);
        if (start.kind === "ground") {
            const position = start.position.clone();
            position.y = world.sampler.heightAt(position.x, position.z);
            this.model.resetOnGround({
                position,
                heading: start.heading,
                engineRunning: start.engineRunning,
            });
            // The crew has already set the flaps when the engines are running.
            if (!isLight(spec) && !thermals) this.model.state.flapAngle = initial.flapLever;
        } else {
            this.model.resetInAir({
                position: start.position.clone(),
                heading: start.heading,
                airspeedKnots: start.airspeedKnots,
                engineRunning: true,
                flaps: start.flaps,
                gearDown: start.gearDown,
                throttle,
            });
            const trim = this.model.trimSetting;
            this.controls.elevatorTrim = this.pilot.controls.elevatorTrim = trim;
        }
        const course = Math.round(setup.target.end.heading);
        this.instruments = { altimeterSetting: 29.92, headingBug: course, course };
        this.copy(this.controls, this.surfaceControls);
        this.autoflight = new Autoflight(spec);
        this.autoflight.reset(this.model.state, course);
        if (start.kind === "air") {
            const feet = this.model.state.position.y * FEET_PER_METRE;
            this.autoflight.state.targetAltitude = Math.round(feet / 100) * 100;
            this.autoflight.state.targetSpeed = start.airspeedKnots;
        }
        this.laws = new FlightControlLaws(spec);
        this.laws.reset(this.model.state);
        this.glider = thermals && new GliderFlight(setup, this.model, thermals, wind);
        this.route = new RouteFlight(spec, this.autoflight, world.sampler, weather, {
            targetChanged: (target) => this.changeTarget(target),
            notice: (text) => events.onNotice?.(text),
            arrived: () => this.arrive(),
            turnAround: (departure) => this.turnAround(departure),
        });
        this.tracker = new LandingTracker(spec);
        this.incident = new Incident(spec, setup);
        this.rudderHelp = new RudderHelp(spec);
        this.coach = new Coach(spec);
        this.coach.reset(setup.definition.plan, start.kind === "air");
        this.model.onTouchdown = (event) => {
            this.tracker.touchdown(event, setup.target);
            if (this.elapsed > 2) events.onTouchdown(event.sinkRateFeetPerMinute);
        };
        updateNavigation(this.navigation, setup.target, this.model.state.position);
    }

    get state() {
        return this.model.state;
    }

    /** Navigation, autopilot, coach and score turn to another runway. */
    private changeTarget(target: RunwayTarget): void {
        const { setup, state } = this;
        if (setup.target.end === target.end) return;
        setup.target = target;
        const course = Math.round(target.end.heading);
        this.instruments.course = course;
        this.autoflight.setCourse(course);
        this.coach.reset("transfer", !state.onGround);
        updateNavigation(this.navigation, target, state.position);
        this.incident.watchDecision();
        this.events.onTargetChanged?.(target);
    }

    /** Parked at the destination, which is where the next flight starts. */
    private arrive(): void {
        this.setup.departure = this.setup.target;
        this.coachInput.departed = false;
        this.coach.reset("transfer", false);
    }

    /** Tows the parked aircraft to the other end of the runway. */
    private turnAround(departure: RunwayTarget): void {
        const { state, spec, pilot } = this;
        const { time, fuelLeft, fuelRight } = state;
        const { airport, end } = departure;
        this.model.resetOnGround({
            position: pointOnRunway(end, lineUpDistance(spec), 0, 0),
            heading: end.heading,
            engineRunning: state.engines.some((engine) => engine.running),
        });
        Object.assign(state, { time, fuelLeft, fuelRight, flapAngle: spec.flaps.takeoff });
        pilot.controls.flapLever = spec.flaps.takeoff;
        pilot.controls.throttle = 0;
        pilot.controls.parkingBrake = true;
        this.setup.departure = departure;
        const direction = end.heading > 90 && end.heading < 270 ? "南" : "北";
        const text = `${airport.name}只能朝${direction}起飞，飞机已经掉头，停在 ${end.designator} 跑道头`;
        this.events.onNotice?.(text);
    }

    applyAction(action: CockpitAction): void {
        const instruments = this.instruments;
        const wrap = (value: number) => (value + 360) % 360;
        if (action.kind === "changeAltimeterSetting") {
            const next = instruments.altimeterSetting + action.delta;
            instruments.altimeterSetting = Math.max(28, Math.min(31, next));
        } else if (action.kind === "changeHeadingBug") {
            instruments.headingBug = wrap(instruments.headingBug + action.delta);
        } else if (action.kind === "changeCourse") {
            instruments.course = wrap(instruments.course + action.delta);
        } else if (action.kind === "autoflight") {
            this.command(action.command);
        } else if (action.kind === "releaseCable") {
            const message = this.pressLaunch();
            if (message) this.events.onNotice?.(message);
        } else {
            if (action.kind === "toggleGear" && !this.gearMayMove()) return;
            if (action.kind === "setThrottle") this.releaseAutothrottle();
            this.pilot.apply(action);
        }
    }

    /** The lever stays down with weight on the wheels. */
    gearMayMove(): boolean {
        if (!this.spec.retractableGear) {
            this.events.onNotice?.("这架飞机的起落架是固定的");
        } else if (this.state.onGround && this.pilot.controls.gearDown) {
            this.events.onNotice?.("飞机在地面上，不能收起落架");
        } else {
            return true;
        }
        return false;
    }

    command(command: AutoflightCommand): void {
        if (!this.spec.autoflight) {
            this.events.onNotice?.("这架飞机没有自动驾驶");
            return;
        }
        if (this.route.following && command.kind !== "toggleAutothrottle") {
            this.route.release();
            const manual = command.kind !== "toggleAutopilot";
            if (manual) this.events.onNotice?.("已脱离航线，按你选的目标飞；按两次 Z 回到航线");
        }
        this.autoflight.command(command, this.state);
        if (command.kind === "toggleAutopilot") this.followRoute();
    }

    private followRoute(): void {
        const { autopilot, autothrottle } = this.autoflight.state;
        if (!autopilot || !this.route.destination) return;
        if (!autothrottle) this.autoflight.command({ kind: "toggleAutothrottle" }, this.state);
        this.route.follow(this.state);
    }

    toggleAutopilot(): boolean {
        if (!this.spec.autoflight) {
            this.events.onNotice?.("这架飞机没有自动驾驶");
            return false;
        }
        const engage = !this.autoflight.state.autopilot;
        const changed = engageAutomation(this.autoflight, this.state, engage);
        if (changed && engage) this.followRoute();
        return changed;
    }

    /** The landing card with the decision and failure rules applied. */
    landingCard(): Report | null {
        const report = this.tracker.report();
        return (
            report && (this.glider?.landing(report) ?? this.incident.landing(report, this.state))
        );
    }

    pressLaunch(): string | undefined {
        return this.glider?.pressLaunch(this.state);
    }

    /** A finished exercise of either kind, handed out once. */
    takeReport(): Report | null {
        return this.glider?.takeReport() ?? this.incident.takeReport();
    }

    goAround(): KeyResult {
        const state = this.state;
        if (state.onGround) return { click: false, message: "复飞只能在空中用" };
        this.incident.goAround(state);
        const controls = this.pilot.controls;
        const { heights, attitudes } = this.spec;
        if (isLight(this.spec)) {
            controls.throttle = controls.mixture = 1;
            return { click: true, message: "复飞：油门已加满，带杆；正爬升后襟翼收到 20 度" };
        }
        const automatic = this.autoflight.state;
        if (automatic.autopilot) {
            const field = this.setup.target.airport.elevation * FEET_PER_METRE;
            const altitude = field + heights.pattern;
            this.autoflight.command({ kind: "goAround", altitude }, state);
            this.route.goAround();
            return { click: true, message: "复飞：自动驾驶保持跑道方向爬升" };
        }
        if (automatic.approachArmed) this.command({ kind: "armApproach" });
        this.releaseAutothrottle();
        controls.throttle = 1;
        return { click: true, message: `复飞：油门已加满，拉杆抬头到约 ${attitudes.climb} 度` };
    }

    releaseAutothrottle(): void {
        if (!this.autoflight.state.autothrottle) return;
        this.autoflight.command({ kind: "toggleAutothrottle" }, this.state);
        this.events.onNotice?.("自动油门已断开");
    }

    /** `pace` is how often this is called per step of real time; held keys repeat in real time. */
    tick(delta: number, keys: KeySource, pad: PadReading | null, pace = 1): void {
        const state = this.model.state;
        this.elapsed += delta;
        this.adjustTargets(delta / pace, keys);
        if (this.pilot.throttleDemanded(keys, pad)) this.releaseAutothrottle();
        this.pilot.update(
            delta,
            keys,
            pad,
            state.indicatedAirspeed,
            state.onGround,
            healthyEnginesRunning(state.engines)
        );
        if (this.pilot.throttleDemanded(keys, pad) && this.route.stage === "rollout") {
            this.route.release();
        }
        this.route.update(this.pilot.controls, state, this.navigation, delta);
        const { difficulty } = this.setup;
        if (!this.autoflight.state.autopilot) {
            this.rudderHelp.apply(this.pilot.controls, state, difficulty, delta);
        }
        this.copy(this.pilot.controls, this.controls);
        const automatic = this.autoflight.state;
        this.assists.apply(
            this.controls,
            state,
            {
                difficulty: this.setup.difficulty,
                pitchKeys: this.pilot.pitchActive,
                rollKeys: this.pilot.rollActive,
                pedalKeys: this.pilot.pedalActive,
                runwayHeading: this.setup.target.end.heading,
                // Transports fly their own yaw damper and fly-by-wire laws.
                coordinate: isLight(this.spec) || !!this.glider || state.onGround,
                hold:
                    !this.spec.flyByWire &&
                    !automatic.autopilot &&
                    this.glider?.winch.status !== "pulling",
            },
            delta
        );
        this.glider?.assist(this.controls, state, {
            pitch: this.pilot.pitchActive,
            roll: this.pilot.rollActive,
        });
        const stick = Math.max(
            Math.abs(this.pilot.controls.aileron),
            Math.abs(this.pilot.controls.elevator)
        );
        if (automatic.autopilot && stick > OVERRIDE_STICK) {
            this.autoflight.command({ kind: "toggleAutopilot" }, state);
        }
        this.autoflight.apply(this.controls, state, this.navigation, delta);
        // Levers moved by the automation stay where it left them.
        if (automatic.autothrottle) this.pilot.controls.throttle = this.controls.throttle;
        if (automatic.autopilot) {
            this.pilot.controls.elevatorTrim = this.controls.elevatorTrim;
            this.pilot.controls.rudderTrim = this.controls.rudderTrim;
        }
        if (this.override) Object.assign(this.controls, this.override);
        this.laws.apply(this.controls, state, this.surfaceControls, delta);
        this.model.step(this.surfaceControls, delta);
        this.tracker.observe(state.heightAboveGround);
        this.glider?.update(delta, state, this.setup.departure.airport.runwayLength);
        updateNavigation(this.navigation, this.setup.target, state.position);
        this.incident.update(state, this.controls.throttle, this.coaching.phase, (engine) =>
            this.model.failEngine(engine)
        );
        const usual = this.coach.update(readCoachInput(this.coachInput, this));
        this.coaching = routeCoaching(this, usual);
    }

    private copy(source: ControlInputs, target: ControlInputs): void {
        const { switches, ...rest } = source;
        Object.assign(target, rest);
        Object.assign(target.switches, switches);
    }

    private adjustTargets(delta: number, keys: KeySource): void {
        this.repeat.update(delta, keys.held, (code, fast) => {
            const command = autopilotAdjustment(code, fast);
            if (command) this.command(command);
        });
    }
}
