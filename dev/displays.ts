/**
 * Cockpit screen test page. Query parameters: style (airbus, boeing, proline), aircraft, airspeed,
 * altitude (feet), pitch, bank, heading, vs, spool, flaps (degrees), gear (0 … 1), ap, loc, gs,
 * rev, brake, distance (NM), power (0 = off), ground=1, animate=1, perf=1, only (primary,
 * navigation, engine, system, standby).
 */
import { WebGLRenderer } from "three";
import {
    createEngineDisplay,
    createNavigationDisplay,
    createPrimaryFlightDisplay,
    createStandbyDisplay,
    createSystemDisplay,
    type DisplayStyle,
} from "../src/aircraft/displays";
import { AIRCRAFT_SPECS } from "../src/core/aircraft-specs";
import { createAutoflightState, createEngineState } from "../src/core/defaults";
import type { AircraftId, AircraftState, CockpitUpdate } from "../src/core/types";
import { AIRPORTS, WORLD_EXTENT } from "../src/world/layout";

const query = new URLSearchParams(location.search);
const param = (name: string, fallback: number) => Number(query.get(name) ?? fallback);
const styles: Record<AircraftId, DisplayStyle> = {
    c172: "proline",
    ask21: "proline",
    f16: "airbus",
    kingair350: "proline",
    a320: "airbus",
    b747: "boeing",
    a380: "airbus",
};
const requested = query.get("style") as DisplayStyle | null;
const fallbackAircraft =
    requested === "boeing" ? "b747" : requested === "proline" ? "kingair350" : "a320";
const aircraft = (query.get("aircraft") ?? fallbackAircraft) as AircraftId;
const spec = AIRCRAFT_SPECS[aircraft];
const style = requested ?? styles[aircraft];
const onGround = param("ground", 0) === 1;

/** Painted stand-in for the world map: land, sea and a few roads. */
function fakeMap(): HTMLCanvasElement {
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = 1024;
    const context = canvas.getContext("2d")!;
    context.fillStyle = "#4d7a3a";
    context.fillRect(0, 0, 1024, 1024);
    context.fillStyle = "#2a5d8f";
    context.fillRect(0, 700, 1024, 324);
    context.strokeStyle = "#c8c2a0";
    context.lineWidth = 3;
    for (let i = 0; i < 1024; i += 90) {
        context.beginPath();
        context.moveTo(i, 0);
        context.lineTo(1024 - i, 1024);
        context.stroke();
    }
    return canvas;
}

const home = AIRPORTS[0];
const runway = home.ends[0];
const radians = Math.PI / 180;
const distance = param("distance", 4);
const heading = param("heading", runway.heading);
const autoflight = createAutoflightState(spec);
autoflight.targetHeading = runway.heading;
autoflight.targetAltitude = 4000;
autoflight.targetSpeed = spec.speeds.pattern;
autoflight.directorPitch = param("pitch", 3) + 2;
if (param("ap", 0) === 1) {
    autoflight.autopilot = autoflight.autothrottle = true;
    autoflight.lateralMode = "heading";
    autoflight.verticalMode = "altitude";
    autoflight.approachArmed = true;
}
const reverse = param("rev", 0);
const engines = Array.from({ length: spec.engineCount }, () => ({
    ...createEngineState(),
    running: true,
    revolutionsPerMinute: 1650,
    lowSpool: param("spool", 72),
    highSpool: param("spool", 72) * 0.4 + 58,
    torque: param("spool", 72),
    exhaustGasTemperature: 1180,
    fuelFlow: spec.engineKind === "turboprop" ? 58 : aircraft === "b747" ? 820 : 360,
    reverser: reverse,
}));
const gear = param("gear", 1);
const flaps = param("flaps", spec.flaps.landing);
const speed = param("airspeed", onGround ? 30 : spec.speeds.final + 8);
const altitude = param("altitude", onGround ? 0 : 1480) / 3.28084;
const gallons = spec.engineKind === "turboprop" ? 180 : aircraft === "b747" ? 7000 : 1000;
const state = {
    time: 0,
    position: runway.threshold
        .clone()
        .set(
            runway.threshold.x - Math.sin(runway.heading * radians) * distance * 1852 + 300,
            altitude,
            runway.threshold.z + Math.cos(runway.heading * radians) * distance * 1852
        ),
    indicatedAirspeed: speed,
    trueAirspeed: speed * 1.04,
    groundSpeed: onGround ? speed : speed * 1.04 - 8,
    altitude,
    heightAboveGround: onGround ? 0 : altitude - home.elevation,
    heading,
    track: heading + (onGround ? 0 : 4),
    pitch: param("pitch", onGround ? 0 : 3),
    bank: param("bank", 0),
    verticalSpeed: param("vs", onGround ? 0 : -720),
    loadFactor: 1,
    mach: speed / 640,
    lateralAcceleration: 0,
    flapAngle: flaps,
    surfaces: { elevator: -0.08, aileron: 0.1, rudder: 0.05 },
    fuelLeft: gallons,
    fuelRight: gallons * 0.97,
    engines,
    engine: engines[0],
    gearPosition: gear,
    spoilerPosition: param("brake", 0),
    busVoltage: param("power", 1) * 28,
    stallWarning: 0,
    stalled: false,
    onGround,
} as Partial<AircraftState> as AircraftState;

const update: CockpitUpdate = {
    spec,
    autoflight,
    state,
    controls: {
        elevator: onGround ? 0.4 : 0,
        aileron: onGround ? -0.3 : 0,
        rudder: 0,
        throttle: 0.5,
        mixture: 1,
        flapLever: flaps,
        elevatorTrim: 0.18,
        brakeLeft: 0,
        brakeRight: 0.4,
        parkingBrake: onGround && speed < 1,
        ignition: "both",
        switches: {
            battery: param("power", 1) === 1,
            alternator: true,
            avionics: true,
            fuelPump: true,
            beacon: true,
            strobe: true,
            navigationLights: true,
            landingLight: true,
        },
        gearDown: gear > 0.5,
        speedBrake: param("brake", 0),
        spoilersArmed: !onGround,
        reverseThrust: reverse,
        rudderTrim: 0,
    },
    instruments: { altimeterSetting: 29.92, headingBug: runway.heading, course: runway.heading },
    navigation: {
        targetName: `${home.id} ${runway.designator}`,
        distance,
        bearing: runway.heading - 2,
        localizerDeflection: param("loc", -0.3),
        glideSlopeDeflection: param("gs", 0.25),
        localizerValid: true,
        glideSlopeValid: !onGround,
    },
    lighting: {} as CockpitUpdate["lighting"],
    delta: 1 / 60,
    airports: AIRPORTS,
    route: null,
};

const options = { style, mapCanvas: fakeMap(), mapExtent: WORLD_EXTENT };
const factories = {
    primary: createPrimaryFlightDisplay,
    navigation: createNavigationDisplay,
    engine: createEngineDisplay,
    system: createSystemDisplay,
    standby: createStandbyDisplay,
};
const only = query.get("only");
const displays = Object.entries(factories)
    .filter(([name]) => !only || name === only)
    .map(([, factory]) => factory(options));
const container = document.getElementById("screens")!;
const info = document.getElementById("info")!;
if (only) container.className = "single";
for (const display of displays) container.append(display.texture.image as HTMLCanvasElement);

function step(delta: number): void {
    state.time += delta;
    update.delta = delta;
    for (const display of displays) display.update(update);
}

/** Moves the aircraft so that every number on the screens keeps changing. */
function animate(time: number): void {
    state.bank = 20 * Math.sin(time * 0.6);
    state.pitch = 4 + 4 * Math.sin(time * 0.9);
    state.heading = (heading + time * 6) % 360;
    state.track = (state.heading + 4) % 360;
    state.indicatedAirspeed = speed + 25 * Math.sin(time * 0.4);
    state.altitude = altitude + 60 * Math.sin(time * 0.3);
    state.verticalSpeed = 1200 * Math.cos(time * 0.3);
}

step(1 / 60);

/** Average and worst CPU time per frame at 60 fps, with and without the texture upload. */
function measure(): string {
    const renderer = new WebGLRenderer();
    const versions = displays.map(() => 0);
    const frames = 900;
    let drawing = 0;
    let uploading = 0;
    let worst = 0;
    let shared = 0;
    for (let frame = 0; frame < frames; frame++) {
        animate(frame / 60);
        const start = performance.now();
        step(1 / 60);
        const drawn = performance.now();
        let redrawn = 0;
        displays.forEach((display, index) => {
            if (display.texture.version === versions[index]) return;
            versions[index] = display.texture.version;
            renderer.initTexture(display.texture);
            redrawn++;
        });
        const end = performance.now();
        if (redrawn > 1) shared++;
        drawing += drawn - start;
        uploading += end - drawn;
        if (frame > 10) worst = Math.max(worst, end - start);
    }
    renderer.dispose();
    return (
        `${displays.length} screens: draw ${(drawing / frames).toFixed(3)} ms/frame, ` +
        `upload ${(uploading / frames).toFixed(3)} ms/frame, worst ${worst.toFixed(2)} ms, ` +
        `frames with two or more redraws ${shared}/${frames}`
    );
}

if (param("perf", 0) === 1) info.textContent = measure();

if (param("animate", 0) === 1) {
    let previous = performance.now();
    const loop = (now: number) => {
        const delta = Math.min(0.1, (now - previous) / 1000);
        previous = now;
        animate(now / 1000);
        step(delta);
        requestAnimationFrame(loop);
    };
    requestAnimationFrame(loop);
}
