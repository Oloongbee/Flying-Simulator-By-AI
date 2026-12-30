/**
 * Shared contracts between physics, world, aircraft visuals and game code.
 *
 * World frame (three.js convention, metres): +X east, +Y up, +Z south. North is -Z.
 * Body frame (three.js convention): +X right wing, +Y up, -Z nose. Origin at the centre of gravity.
 * Headings are degrees clockwise from north; magnetic variation is zero.
 */
import type { Group, Object3D, Quaternion, Scene, Vector3, WebGLRenderer } from "three";

export type IgnitionPosition = "off" | "right" | "left" | "both" | "start";
/** Flap angle in degrees at one of the detents of the current aircraft. */
export type FlapSetting = number;

export interface SwitchStates {
    battery: boolean;
    alternator: boolean;
    avionics: boolean;
    fuelPump: boolean;
    beacon: boolean;
    strobe: boolean;
    navigationLights: boolean;
    landingLight: boolean;
}

/** Positions of the controls in the cockpit, after input smoothing. */
export interface ControlInputs {
    /** -1 yoke full forward (nose down) … +1 yoke full back (nose up). */
    elevator: number;
    /** -1 full left … +1 full right. */
    aileron: number;
    /** -1 full left pedal … +1 full right pedal. */
    rudder: number;
    /** 0 idle … 1 full. */
    throttle: number;
    /** 0 idle cut-off … 1 full rich. */
    mixture: number;
    flapLever: FlapSetting;
    /** -1 full nose down … +1 full nose up. */
    elevatorTrim: number;
    /** 0 … 1 per wheel. */
    brakeLeft: number;
    brakeRight: number;
    parkingBrake: boolean;
    ignition: IgnitionPosition;
    switches: SwitchStates;
    /** Landing gear lever. Always true on fixed-gear aircraft. */
    gearDown: boolean;
    /** 0 retracted … 1 full speed brake / ground spoilers. */
    speedBrake: number;
    /** Ground spoilers deploy by themselves at touchdown. */
    spoilersArmed: boolean;
    /** -1 left … +1 right; adds to the pedals. Used against asymmetric thrust. */
    rudderTrim: number;
    /** 0 … 1 reverse thrust; only effective with the throttle at idle and weight on wheels. */
    reverseThrust: number;
}

export interface EngineState {
    /** True while combustion sustains itself. */
    running: boolean;
    /** Damaged for good: it cannot burn fuel again. */
    failed: boolean;
    cranking: boolean;
    revolutionsPerMinute: number;
    /** 0 … 1 fraction of the rated 180 hp currently delivered to the propeller. */
    powerFraction: number;
    /** US gallons per hour. */
    fuelFlow: number;
    /** Degrees Fahrenheit. */
    exhaustGasTemperature: number;
    oilTemperature: number;
    /** PSI. */
    oilPressure: number;
    /** Newtons, along the nose. */
    thrust: number;
    /** Propeller or fan angle in radians, for animation. */
    propellerAngle: number;
    /** Percent. Low and high pressure spool of a jet; for a turboprop highSpool is the gas generator. */
    lowSpool: number;
    highSpool: number;
    /** Percent of maximum torque (turboprop). */
    torque: number;
    /** 0 stowed … 1 deployed reverser, or beta range of a propeller. */
    reverser: number;
}

export interface WheelState {
    onGround: boolean;
    /** Strut compression in metres. */
    compression: number;
    /** Normal load in newtons. */
    load: number;
    /** 0 … 1 how hard the tyre is skidding (for audio and smoke). */
    skid: number;
    /** Accumulated wheel rotation in radians, for animation. */
    spinAngle: number;
}

export type CrashReason =
    | "collision"
    | "hardLanding"
    | "wingStrike"
    | "propellerStrike"
    | "terrain"
    | "water"
    | "obstacle"
    | "overstress"
    | "overspeed";

export interface TouchdownEvent {
    time: number;
    position: Vector3;
    /** Positive number, feet per minute at first main wheel contact. */
    sinkRateFeetPerMinute: number;
    indicatedAirspeed: number;
    pitch: number;
    bank: number;
    heading: number;
    /** Degrees between track over ground and nose heading. */
    crabAngle: number;
}

/** Everything the rest of the game may read. Owned and mutated in place by the flight model. */
export interface AircraftState {
    time: number;
    position: Vector3;
    orientation: Quaternion;
    /** World frame, m/s. */
    velocity: Vector3;
    /** Body frame (three.js axes), rad/s. */
    angularVelocity: Vector3;

    /** Knots. */
    indicatedAirspeed: number;
    calibratedAirspeed: number;
    trueAirspeed: number;
    groundSpeed: number;
    /** Metres above sea level of the centre of gravity. */
    altitude: number;
    /** Metres between the lowest wheel (extended) and the ground below. */
    heightAboveGround: number;
    /** Degrees. */
    heading: number;
    /** Degrees, track over ground. */
    track: number;
    /** Degrees, positive nose up. */
    pitch: number;
    /** Degrees, positive right wing down. */
    bank: number;
    /** Degrees per second, positive to the right. */
    turnRate: number;
    /** Feet per minute, instantaneous. */
    verticalSpeed: number;
    /** Degrees. */
    angleOfAttack: number;
    /** Degrees, positive when the relative wind comes from the right. */
    sideslip: number;
    /** Normal load factor in g. */
    loadFactor: number;
    mach: number;
    /** Lateral acceleration in g felt by the ball, positive pushes the ball to the right. */
    lateralAcceleration: number;

    /** True flap angle in degrees while the motor runs. */
    flapAngle: number;
    /** Surface deflections in radians. Elevator and rudder: positive trailing edge down / left. */
    surfaces: { elevator: number; aileron: number; rudder: number };
    /** US gallons. */
    fuelLeft: number;
    fuelRight: number;
    /** Nose, left main, right main. */
    wheels: [WheelState, WheelState, WheelState];
    /** Same object as `engines[0]`. */
    engine: EngineState;
    /** From left to right. */
    engines: EngineState[];
    /** 0 retracted … 1 down and locked. Always 1 on fixed-gear aircraft. */
    gearPosition: number;
    /** 0 … 1 actual spoiler panel extension. */
    spoilerPosition: number;
    /** Volts and amps for the electrical gauges. */
    busVoltage: number;
    batteryCurrent: number;

    /** 0 … 1 intensity of the reed stall horn. */
    stallWarning: number;
    /** 0 … 1 airframe buffet for camera shake. */
    buffet: number;
    stalled: boolean;
    onGround: boolean;
    crashed: CrashReason | null;
}

export type SurfaceKind = "runway" | "taxiway" | "grass" | "rough" | "water";

export interface TerrainSampler {
    /** Terrain (or water surface) height in metres above sea level. Must match the rendered mesh. */
    heightAt(east: number, south: number): number;
    surfaceAt(east: number, south: number): SurfaceKind;
    /** True when the point is inside a building or a tree crown. */
    obstacleAt(east: number, up: number, south: number): boolean;
}

export interface WeatherSettings {
    /** Direction the wind blows FROM, degrees. */
    windDirection: number;
    /** Knots at 10 m above ground. */
    windSpeed: number;
    gustSpeed: number;
    /** 0 calm … 1 rough. */
    turbulence: number;
}

/** What limits the view. Heights and distances in metres. */
export interface SkyConditions {
    /** Meteorological visibility below the cloud; 40000 is a clear day. */
    visibility: number;
    /** Base of a solid overcast above sea level; null without one. */
    ceiling: number | null;
    /** 0 dry … 1 heavy rain. */
    rain: number;
}

export interface WindField {
    settings: WeatherSettings;
    /** Writes the air velocity (world frame, m/s, direction the air moves TO) into `target`. */
    sample(position: Vector3, heightAboveGround: number, time: number, target: Vector3): Vector3;
}

export interface RunwayEnd {
    /** "09" */
    designator: string;
    /** Degrees, true = magnetic. */
    heading: number;
    /** Landing threshold on the centreline, at surface height. */
    threshold: Vector3;
}

export interface Airport {
    id: string;
    name: string;
    /** Metres. */
    elevation: number;
    center: Vector3;
    runwayLength: number;
    runwayWidth: number;
    /** First entry is the main landing direction. */
    ends: [RunwayEnd, RunwayEnd];
    /** Index of the only end that can be landed on, where terrain closes the other one. */
    landingEnd?: 0 | 1;
    /** Longest aircraft class the airport accepts. */
    maximumClass: AircraftClass;
    /** A parking position on the apron and the heading the aircraft faces there. */
    parking: { position: Vector3; heading: number };
}

export type TimeOfDay = "dawn" | "noon" | "dusk" | "night";

export interface LightingState {
    /** Unit vector pointing from the scene towards the sun (or moon at night). World frame. */
    sunDirection: Vector3;
    sunColor: number;
    sunIntensity: number;
    skyColor: number;
    groundColor: number;
    ambientIntensity: number;
    /** Tone mapping exposure. */
    exposure: number;
    /** 0 day … 1 night, drives cockpit lamps and city lights. */
    nightFactor: number;
}

export interface WorldUpdate {
    cameraPosition: Vector3;
    aircraftPosition: Vector3;
    /** Simulation seconds. */
    time: number;
    delta: number;
    /** World frame, m/s, direction the air moves to, near the ground. Drives the windsock. */
    groundWind: Vector3;
    landingLightOn: boolean;
    aircraftOrientation: Quaternion;
}

export interface World {
    scene: Scene;
    sampler: TerrainSampler;
    airports: Airport[];
    lighting: LightingState;
    setTimeOfDay(timeOfDay: TimeOfDay): void;
    setSky(sky: SkyConditions): void;
    update(update: WorldUpdate): void;
    /** 0 … 1, how deep the camera is inside a cloud. */
    cloudDensityAt(position: Vector3): number;
    /** Half width in metres of the area around the aircraft that receives shadows. */
    setShadowExtent(halfSize: number): void;
    /** North-up top view of the whole world for maps. Covers `mapExtent` metres on each side. */
    mapCanvas: HTMLCanvasElement;
    mapExtent: number;
}

export type WorldFactory = (
    renderer: WebGLRenderer,
    onProgress: (fraction: number, label: string) => void
) => Promise<World>;

/** "cabin": the captain has left the seat and walks about inside. */
export type ViewMode = "cockpit" | "cabin" | "chase" | "tower" | "flyby";

/** Exterior airframe. Rendered in the world scene and, from inside, in the cockpit scene. */
export interface AircraftExterior {
    group: Group;
    update(state: AircraftState, controls: ControlInputs, delta: number): void;
    /**
     * "full": outside views. "shadowOnly": invisible but still casts a shadow (world pass of the
     * cockpit view). "fromInside": hides only what would block the pilot's eye.
     */
    setMode(mode: "full" | "shadowOnly" | "fromInside"): void;
}

/** What a pointer interaction in the cockpit asks the game to do. */
export type CockpitAction =
    | { kind: "setThrottle"; value: number }
    | { kind: "setMixture"; value: number }
    | { kind: "changeTrim"; delta: number }
    | { kind: "stepFlaps"; direction: 1 | -1 }
    | { kind: "toggleParkingBrake" }
    | { kind: "stepIgnition"; direction: 1 | -1 }
    | { kind: "holdStarter"; active: boolean }
    | { kind: "toggleSwitch"; name: keyof SwitchStates }
    | { kind: "toggleGear" }
    | { kind: "setSpeedBrake"; value: number }
    | { kind: "setReverseThrust"; value: number }
    /** Glider: starts the winch launch on the ground, drops the cable in the air. */
    | { kind: "releaseCable" }
    | { kind: "autoflight"; command: AutoflightCommand }
    | { kind: "changeAltimeterSetting"; delta: number }
    | { kind: "changeHeadingBug"; delta: number }
    | { kind: "changeCourse"; delta: number };

/** Hand-set instrument knobs. */
export interface InstrumentSettings {
    /** Inches of mercury. */
    altimeterSetting: number;
    headingBug: number;
    course: number;
}

/** Guidance to the selected runway, shown on the course deviation indicator and the GPS. */
export interface NavigationState {
    targetName: string;
    /** Nautical miles to the threshold. */
    distance: number;
    /** Degrees. */
    bearing: number;
    /** -1 … +1 full scale; positive means the runway centreline is to the right. */
    localizerDeflection: number;
    /** -1 … +1 full scale; positive means the glide slope is above the aircraft. */
    glideSlopeDeflection: number;
    localizerValid: boolean;
    glideSlopeValid: boolean;
}

/** Autopilot, autothrottle and flight director. Owned and mutated in place by `src/autoflight`. */
export interface AutoflightState {
    available: boolean;
    autopilot: boolean;
    autothrottle: boolean;
    lateralMode: "off" | "heading" | "localizer" | "rollout";
    verticalMode: "off" | "altitude" | "verticalSpeed" | "glideSlope" | "flare";
    /** Localizer and glide slope will be captured when they come alive. */
    approachArmed: boolean;
    /** Degrees. */
    targetHeading: number;
    /** Feet above sea level. */
    targetAltitude: number;
    /** Feet per minute, used in verticalSpeed mode and as climb/descent rate towards the altitude. */
    targetVerticalSpeed: number;
    /** Knots indicated. */
    targetSpeed: number;
    /** Flight director bars, degrees of commanded pitch and bank. */
    directorPitch: number;
    directorBank: number;
}

export type AutoflightCommand =
    | { kind: "toggleAutopilot" }
    | { kind: "toggleAutothrottle" }
    | { kind: "armApproach" }
    /** Climb straight ahead to `altitude` feet above sea level at climb power. */
    | { kind: "goAround"; altitude: number }
    | { kind: "changeHeading"; delta: number }
    | { kind: "changeAltitude"; delta: number }
    | { kind: "changeVerticalSpeed"; delta: number }
    | { kind: "changeSpeed"; delta: number };

export type AircraftId = "c172" | "ask21" | "kingair350" | "f16" | "a320" | "b747" | "a380";
/** Ordered from small to large. */
export type AircraftClass = "light" | "turboprop" | "narrowBody" | "wideBody";

export interface FlapDetent {
    /** Text on the lever, e.g. "10", "1+F", "FULL". */
    label: string;
    /** Value of `flapLever` and `flapAngle` at this detent. */
    degrees: number;
    /** Maximum indicated airspeed in knots with this setting; null when unlimited. */
    maximumSpeed: number | null;
}

/** Everything the game, coach, displays and views need to know about one aircraft type. */
export interface AircraftSpec {
    id: AircraftId;
    aircraftClass: AircraftClass;
    /** Chinese kind of aircraft on the selection card, e.g. "窄体客机". */
    category: string;
    /** Chinese name, e.g. "空客 A320". */
    name: string;
    /** One sentence in Chinese for the selection screen. */
    summary: string;
    /** "none": a glider; its `state.engines` holds one engine that never runs. */
    engineKind: "piston" | "turboprop" | "turbofan" | "none";
    engineCount: number;
    /** Throttle position above which the afterburner lights; null without one. */
    afterburner: number | null;
    /** Metres. */
    wingSpan: number;
    length: number;
    height: number;
    /** Kilograms used by the scenarios. */
    typicalMass: number;
    maximumMass: number;
    flapDetents: FlapDetent[];
    retractableGear: boolean;
    speedBrake: boolean;
    reverseThrust: boolean;
    /** Autopilot, autothrottle and flight director installed. */
    autoflight: boolean;
    /** Flight control computers: airliner normal law, or fighter load factor and roll rate law. */
    flyByWire: false | "airliner" | "fighter";
    steering: "yoke" | "sideStick" | "centreStick";
    /** Pilot eye in the body frame. */
    eyePosition: Vector3;
    /** Far plane needed by the cockpit scene, metres. */
    cockpitFarPlane: number;
    /** Comfortable distance of the chase camera, metres. */
    chaseDistance: number;
    /** Knots indicated at `typicalMass`. */
    speeds: {
        rotate: number;
        initialClimb: number;
        /** Clean manoeuvring / pattern speed. */
        pattern: number;
        base: number;
        final: number;
        cruise: number;
        /** Lowest selectable speed in clean configuration. */
        minimumClean: number;
        /** Best glide or engine-out speed. */
        glide: number;
        maximumGearExtended: number | null;
        neverExceed: number;
        maximumMach: number | null;
    };
    /** Flap degrees to use. */
    flaps: { takeoff: number; pattern: number; base: number; landing: number };
    /** Nose-up degrees. */
    attitudes: { rotation: number; climb: number; flare: number; tailStrike: number };
    /** Feet above the runway. */
    heights: { flare: number; retractFlaps: number; pattern: number };
    /** Feet per minute of a firm but undamaging touchdown, and of a structural failure. */
    touchdown: { good: number; hard: number; crash: number };
    /** Lateral distance of the downwind leg and length of final in nautical miles. */
    pattern: { downwindOffset: number; finalLength: number };
    /** Shortest runway in metres that the scenarios use. */
    minimumRunway: number;
    /** Throttle position (0 … 1) for level flight in the pattern and on a 3° final, landing flaps. */
    throttleHints: { cruise: number; pattern: number; final: number };
}

export interface CockpitUpdate {
    spec: AircraftSpec;
    autoflight: AutoflightState;
    state: AircraftState;
    controls: ControlInputs;
    instruments: InstrumentSettings;
    navigation: NavigationState;
    lighting: LightingState;
    delta: number;
    airports: Airport[];
    /** Way to the chosen destination in world metres; null without one. */
    route: ReadonlyArray<{ east: number; south: number }> | null;
}

export interface CockpitControl {
    /** Chinese tooltip, e.g. "油门：上下拖动". */
    label: string;
    object: Object3D;
    /** "drag" controls report vertical drags, "click" controls report button presses. */
    interaction: "drag" | "click" | "hold";
    /** Called with +1/-1 for left/right click or wheel ticks. */
    onStep?: (direction: 1 | -1) => CockpitAction | null;
    /** Called while dragging; `amount` is the vertical drag since the last call, up = positive, 1 = full travel. */
    onDrag?: (amount: number) => CockpitAction | null;
    onHold?: (active: boolean) => CockpitAction | null;
}

/** Where the captain's centre may be, body frame metres; the body's width is already taken off. */
export interface WalkArea {
    left: number;
    right: number;
    front: number;
    aft: number;
    /** Height of the floor; stairs rise or fall evenly to `aftFloor` at the aft end. */
    floor: number;
    aftFloor?: number;
}

/** A point on the floor, body frame. */
export interface FloorPoint {
    x: number;
    y: number;
    z: number;
}

export interface PassengerSeat extends FloorPoint {
    /** Row and letter, e.g. "12A". */
    label: string;
}

/** How the aircraft sounds at one place in the cabin; every value is 0 … 1 except `side`. */
export interface SoundPlace {
    /** Closeness to the engines, and how far behind them, where the jets roar. */
    engines: number;
    behind: number;
    /** Closeness to the wall with its airflow; `side` is -1 at the left wall, 1 at the right. */
    wall: number;
    side: number;
    /** People around. */
    company: number;
}

/** The part of an aircraft behind the pilots that can be walked through. */
export interface Cabin {
    /** Overlapping rectangles that together make up the free floor. */
    areas: WalkArea[];
    /** Where the captain stands after getting up; close to it they can sit down again. */
    seat: FloorPoint;
    /** Passenger seats nobody sits in. */
    freeSeats: PassengerSeat[];
    /** Chinese name of the place, e.g. "客舱第 12 排". */
    placeName(point: FloorPoint): string;
    soundAt(point: FloorPoint): SoundPlace;
    /** Shows the interior around the walker; null hides it while everyone is seated. */
    setWalker(point: FloorPoint | null, shadows: boolean): void;
}

export interface Cockpit {
    /** Interior in the body frame. Goes into its own scene, drawn after the world. */
    group: Group;
    /** Pilot eye point in the body frame. */
    eyePosition: Vector3;
    controls: CockpitControl[];
    /** Only aircraft with a walkable interior have one. */
    cabin?: Cabin;
    update(update: CockpitUpdate): void;
}
