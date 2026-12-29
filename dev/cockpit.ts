/**
 * Cockpit test page. Query parameters: aircraft (c172, kingair350, a320, b747), spool (percent),
 * torque, gear (0 … 1), brake (speed brake 0 … 1), reverse, mach, ap (1 = autopilot on), airspeed, pitch, bank, heading, altitude (feet), rpm, flaps,
 * night, yaw, look (degrees), zoom, elevator, aileron, rudder, throttle, mixture, lateral, turn,
 * vs, loc, gs, power (0 = electrics off), sun (x,y,z), exterior (0 = hide).
 */
import {
    ACESFilmicToneMapping,
    BackSide,
    Euler,
    Mesh,
    PCFShadowMap,
    PerspectiveCamera,
    Raycaster,
    Scene,
    ShaderMaterial,
    SphereGeometry,
    Vector2,
    Vector3,
    Quaternion,
    WebGLRenderer,
} from "three";
import { AIRCRAFT_KITS } from "../src/aircraft/registry";
import { AIRCRAFT_SPECS } from "../src/core/aircraft-specs";
import { createAutoflightState, createEngineState } from "../src/core/defaults";
import type { AircraftExterior, AircraftId, CockpitUpdate } from "../src/core/types";
import { AIRPORTS } from "../src/world/layout";

const query = new URLSearchParams(location.search);
const param = (name: string, fallback: number) => Number(query.get(name) ?? fallback);
const radians = Math.PI / 180;
const night = param("night", 0);
const powered = param("power", 1) === 1;
const rpm = param("rpm", 2350);

const aircraft = (query.get("aircraft") ?? "c172") as AircraftId;
const spec = AIRCRAFT_SPECS[aircraft];
const kit = AIRCRAFT_KITS[aircraft];
const autoflight = createAutoflightState(spec);
autoflight.targetHeading = 120;
autoflight.targetAltitude = 4000;
if (param("ap", 0) === 1) {
    autoflight.autopilot = autoflight.autothrottle = true;
    autoflight.lateralMode = "heading";
    autoflight.verticalMode = "altitude";
}
const engines = Array.from({ length: spec.engineCount }, () => ({
    ...createEngineState(),
    running: rpm > 500,
    revolutionsPerMinute: rpm,
    powerFraction: rpm / 3000,
    fuelFlow: spec.engineKind === "piston" ? rpm / 260 : 380,
    exhaustGasTemperature: 1350,
    oilTemperature: 180,
    oilPressure: rpm > 500 ? 70 : 0,
    thrust: 1000,
    lowSpool: param("spool", 82),
    highSpool: param("spool", 82) * 0.6 + 40,
    torque: param("torque", 70),
    reverser: param("reverse", 0),
}));

const mapCanvas = document.createElement("canvas");
mapCanvas.width = mapCanvas.height = 1024;
const paint = mapCanvas.getContext("2d") as CanvasRenderingContext2D;
paint.fillStyle = "#14466e";
paint.fillRect(0, 0, 1024, 1024);
paint.fillStyle = "#3f6b3a";
paint.beginPath();
paint.arc(512, 512, 400, 0, Math.PI * 2);
paint.fill();
for (let index = 0; index < 500; index++) {
    paint.fillStyle = index % 2 ? "#5c7d3f" : "#8a7f4c";
    paint.fillRect(200 + ((index * 137) % 620), 200 + ((index * 251) % 620), 14, 10);
}

const renderer = new WebGLRenderer({ antialias: true });
renderer.setSize(innerWidth, innerHeight);
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = PCFShadowMap;
renderer.toneMapping = ACESFilmicToneMapping;
renderer.toneMappingExposure = 1;
renderer.autoClear = false;
document.body.appendChild(renderer.domElement);

const zoom = param("zoom", 1);
const camera = new PerspectiveCamera(65, innerWidth / innerHeight, 0.02, spec.cockpitFarPlane);
camera.zoom = zoom;
camera.updateProjectionMatrix();

const orientation = new Quaternion().setFromEuler(
    new Euler(
        param("pitch", 0) * radians,
        -param("heading", 90) * radians,
        -param("bank", 0) * radians,
        "YXZ"
    )
);

const backdrop = new Scene();
backdrop.add(
    new Mesh(
        new SphereGeometry(10, 48, 32),
        new ShaderMaterial({
            side: BackSide,
            uniforms: { night: { value: night } },
            vertexShader: `varying vec3 direction;
                void main() {
                    direction = position;
                    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
                }`,
            fragmentShader: `varying vec3 direction;
                uniform float night;
                void main() {
                    vec3 unit = normalize(direction);
                    vec3 sky = mix(vec3(0.55, 0.68, 0.82), vec3(0.13, 0.3, 0.62), clamp(unit.y * 2.0, 0.0, 1.0));
                    vec3 ground = vec3(0.13, 0.17, 0.08);
                    vec2 cell = floor(unit.xz / max(0.05, -unit.y) * 3.0);
                    ground *= 0.8 + 0.4 * fract(sin(dot(cell, vec2(12.9, 78.2))) * 43758.5);
                    vec3 color = unit.y > 0.0 ? sky : ground;
                    gl_FragColor = vec4(color * (1.0 - night * 0.97), 1.0);
                }`,
        })
    )
);

const cockpit = kit.createCockpit({ mapCanvas, mapExtent: 49152 });
const scene = new Scene();
scene.add(cockpit.group);

// The airframe is optional while it is being written by someone else.
let exterior: AircraftExterior | null = null;
if (param("exterior", 1)) {
    exterior = kit.createExterior();
    exterior.setMode("fromInside");
    scene.add(exterior.group);
}

const sunParts = (query.get("sun") ?? "0.35,0.75,0.45").split(",").map(Number);
const wheel = { onGround: false, compression: 0, load: 0, skid: 0, spinAngle: 0 };
const update: CockpitUpdate = {
    spec,
    autoflight,
    state: {
        time: 0,
        position: new Vector3(-1200, param("altitude", 1500) * 0.3048, -900),
        orientation,
        velocity: new Vector3(),
        angularVelocity: new Vector3(),
        indicatedAirspeed: param("airspeed", 105),
        calibratedAirspeed: param("airspeed", 105),
        trueAirspeed: param("airspeed", 105),
        groundSpeed: param("airspeed", 105),
        altitude: param("altitude", 1500) * 0.3048,
        heightAboveGround: 400,
        heading: param("heading", 90),
        track: param("heading", 90),
        pitch: param("pitch", 0),
        bank: param("bank", 0),
        turnRate: param("turn", param("bank", 0) * 0.15),
        verticalSpeed: param("vs", 0),
        angleOfAttack: 3,
        sideslip: 0,
        loadFactor: 1,
        lateralAcceleration: param("lateral", 0),
        flapAngle: param("flaps", 0),
        surfaces: { elevator: 0, aileron: 0, rudder: 0 },
        fuelLeft: 20,
        fuelRight: 18,
        wheels: [wheel, wheel, wheel],
        engine: engines[0],
        engines,
        mach: param("mach", 0.2),
        gearPosition: param("gear", 1),
        spoilerPosition: param("brake", 0),
        busVoltage: powered ? 28 : 0,
        batteryCurrent: 8,
        stallWarning: 0,
        buffet: 0,
        stalled: false,
        onGround: false,
        crashed: null,
    },
    controls: {
        elevator: param("elevator", 0),
        aileron: param("aileron", 0),
        rudder: param("rudder", 0),
        throttle: param("throttle", 0.75),
        mixture: param("mixture", 1),
        flapLever: param("flaps", 0) as 0,
        elevatorTrim: 0,
        brakeLeft: 0,
        brakeRight: 0,
        parkingBrake: false,
        ignition: "both",
        switches: {
            battery: true,
            alternator: true,
            avionics: true,
            fuelPump: false,
            beacon: true,
            strobe: false,
            navigationLights: false,
            landingLight: false,
        },
        gearDown: param("gear", 1) > 0.5,
        speedBrake: param("brake", 0),
        spoilersArmed: false,
        reverseThrust: param("reverse", 0),
        rudderTrim: 0,
    },
    instruments: { altimeterSetting: 29.92, headingBug: 120, course: 90 },
    navigation: {
        targetName: "青屿机场 09",
        distance: 2.4,
        bearing: 104,
        localizerDeflection: param("loc", 0.3),
        glideSlopeDeflection: param("gs", -0.2),
        localizerValid: true,
        glideSlopeValid: true,
    },
    lighting: {
        sunDirection: new Vector3(sunParts[0], sunParts[1], sunParts[2]).normalize(),
        sunColor: night > 0.5 ? 0x8fa8d8 : 0xfff1dc,
        sunIntensity: night > 0.5 ? 0.08 : 2.6,
        skyColor: night > 0.5 ? 0x1a2440 : 0xb8d4f5,
        groundColor: night > 0.5 ? 0x08090c : 0x6b6450,
        ambientIntensity: night > 0.5 ? 0.25 : 1,
        exposure: 1,
        nightFactor: night,
    },
    delta: 1 / 60,
    airports: AIRPORTS,
    route: null,
};

// Head orientation: yaw positive looks right, look positive looks up.
const head = new Quaternion().setFromEuler(
    new Euler(param("look", -8) * radians, -param("yaw", 0) * radians, 0, "YXZ")
);
camera.position.copy(cockpit.eyePosition);
camera.quaternion.copy(head);
const backdropCamera = camera.clone();
backdropCamera.position.set(0, 0, 0);
backdropCamera.near = 0.1;
backdropCamera.updateProjectionMatrix();
backdropCamera.quaternion.copy(orientation).multiply(head);

const info = document.getElementById("info") as HTMLDivElement;
const raycaster = new Raycaster();
const pointer = new Vector2();
let hovered = "";
addEventListener("pointermove", (event) => {
    pointer.set((event.clientX / innerWidth) * 2 - 1, 1 - (event.clientY / innerHeight) * 2);
    raycaster.setFromCamera(pointer, camera);
    const hit = cockpit.controls.find(
        (control) => raycaster.intersectObject(control.object).length
    );
    hovered = hit?.label ?? "";
});

let frames = 0;
renderer.setAnimationLoop(() => {
    update.state.time += update.delta;
    // Let lagged needles settle quickly right after loading.
    update.delta = frames++ < 20 ? 2 : 1 / 60;
    cockpit.update(update);
    exterior?.update(update.state, update.controls, 1 / 60);
    renderer.info.autoReset = false;
    renderer.info.reset();
    renderer.clear();
    renderer.render(backdrop, backdropCamera);
    renderer.clearDepth();
    renderer.render(scene, camera);
    info.textContent = `draw calls ${renderer.info.render.calls}  triangles ${renderer.info.render.triangles}  ${hovered}`;
});
