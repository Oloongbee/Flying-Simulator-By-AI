// Test page for the exterior model. Query parameters:
//   az, el, dist, tx, ty, tz, fov   orbit camera (az 0 = in front of the nose, 90 = right side)
//   eye=1&yaw=&pitch=               pilot eye view ("fromInside" mode)
//   aircraft=c172|kingair350|a320|b747, gear=0…1, brake=0…1 (spoilers), reverse=0…1, spool
//   ail, elev, rud, trim, flaps, rpm, comp, spin, propangle, lights=1, time, mode
import {
    ACESFilmicToneMapping,
    Color,
    DirectionalLight,
    HemisphereLight,
    Mesh,
    MeshStandardMaterial,
    PCFShadowMap,
    PerspectiveCamera,
    PlaneGeometry,
    PMREMGenerator,
    Quaternion,
    Scene,
    Vector3,
    WebGLRenderer,
} from "three";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import { AIRCRAFT_KITS } from "../src/aircraft/registry.ts";
import { AIRCRAFT_SPECS } from "../src/core/aircraft-specs.ts";
import { createEngineState } from "../src/core/defaults.ts";
import type { AircraftId, AircraftState, ControlInputs } from "../src/core/types.ts";

const query = new URLSearchParams(location.search);
const number = (name: string, fallback: number) => Number(query.get(name) ?? fallback);

const aircraft = (query.get("aircraft") ?? "c172") as AircraftId;
const spec = AIRCRAFT_SPECS[aircraft];
/** Everything in the page scales with the aircraft; the 172 is 1. */
const size = spec.length / 8.28;
const GROUND_LEVEL = {
    c172: -1.3,
    ask21: -0.75,
    kingair350: -1.85,
    f16: -1.9,
    a320: -3.3,
    b747: -4.9,
    a380: -5.2,
}[aircraft];

const renderer = new WebGLRenderer({ antialias: true });
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.setPixelRatio(window.devicePixelRatio);
renderer.toneMapping = ACESFilmicToneMapping;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = PCFShadowMap;
document.body.appendChild(renderer.domElement);

const scene = new Scene();
scene.background = new Color(0x9fc0e0);
scene.environment = new PMREMGenerator(renderer).fromScene(new RoomEnvironment()).texture;
scene.environmentIntensity = 0.5;
scene.add(new HemisphereLight(0xcfe0ff, 0x6a6a55, 0.8));
const sun = new DirectionalLight(0xfff2dd, 2.2);
sun.position.set(-8, 12, -6).multiplyScalar(size);
sun.shadow.camera.far = 60 * size;
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
sun.shadow.camera.left = sun.shadow.camera.bottom = -8 * size;
sun.shadow.camera.right = sun.shadow.camera.top = 8 * size;
sun.shadow.bias = -0.0003;
sun.shadow.normalBias = 0.02;
scene.add(sun);

const ground = new Mesh(
    new PlaneGeometry(400, 400).rotateX(-Math.PI / 2),
    new MeshStandardMaterial({ color: 0x66705c, roughness: 1 })
);
ground.position.y = GROUND_LEVEL;
ground.receiveShadow = true;
scene.add(ground);

const exterior = AIRCRAFT_KITS[aircraft].createExterior();
scene.add(exterior.group);

const flaps = number("flaps", 0);
const rudder = number("rud", 0);
const elevatorInput = number("elev", 0);
const wheel = () => ({
    onGround: true,
    compression: number("comp", 0.06),
    load: 3000,
    skid: 0,
    spinAngle: number("spin", 0),
});
const engines = Array.from({ length: spec.engineCount }, () => ({
    ...createEngineState(),
    running: true,
    revolutionsPerMinute: number("rpm", 0),
    propellerAngle: number("propangle", 0.9),
    lowSpool: number("spool", 25),
    highSpool: number("spool", 25) * 0.6 + 40,
    reverser: number("reverse", 0),
}));
const state = {
    time: number("time", 0.02),
    position: new Vector3(),
    orientation: new Quaternion(),
    flapAngle: flaps,
    surfaces: { elevator: -elevatorInput * 0.45, aileron: 0, rudder: -rudder * 0.3 },
    wheels: [wheel(), wheel(), wheel()],
    engine: engines[0],
    engines,
    gearPosition: number("gear", 1),
    spoilerPosition: number("brake", 0),
    // Glider: wing bending and yaw string.
    loadFactor: number("g", 1),
    indicatedAirspeed: number("airspeed", 60),
    sideslip: number("beta", 0),
    onGround: number("ground", 0) === 1,
} as unknown as AircraftState;
const lightsOn = query.get("lights") === "1";
const controls = {
    elevator: elevatorInput,
    aileron: number("ail", 0),
    rudder,
    elevatorTrim: number("trim", 0),
    gearDown: number("gear", 1) > 0.5,
    speedBrake: number("brake", 0),
    reverseThrust: number("reverse", 0),
    throttle: number("throttle", 0.5),
    switches: {
        battery: true,
        alternator: true,
        beacon: lightsOn,
        strobe: lightsOn,
        navigationLights: lightsOn,
        landingLight: lightsOn,
    },
} as ControlInputs;

const eye = query.get("eye") === "1";
const camera = new PerspectiveCamera(
    number("fov", eye ? 65 : 35),
    window.innerWidth / window.innerHeight,
    eye ? 0.02 : 0.1,
    3000
);
if (eye) {
    camera.position.copy(spec.eyePosition);
    camera.rotation.order = "YXZ";
    camera.rotation.set(
        (number("pitch", 0) * Math.PI) / 180,
        (-number("yaw", 0) * Math.PI) / 180,
        0
    );
} else {
    const azimuth = (number("az", 35) * Math.PI) / 180;
    const elevation = (number("el", 12) * Math.PI) / 180;
    const distance = number("dist", 18 * size);
    const target = new Vector3(number("tx", 0), number("ty", 0), number("tz", 1.2));
    camera.position
        .set(
            Math.sin(azimuth) * Math.cos(elevation),
            Math.sin(elevation),
            -Math.cos(azimuth) * Math.cos(elevation)
        )
        .multiplyScalar(distance)
        .add(target);
    camera.lookAt(target);
    if (camera.position.y < GROUND_LEVEL) ground.visible = false;
}
exterior.setMode((query.get("mode") as "full" | null) ?? (eye ? "fromInside" : "full"));
exterior.update(state, controls, 1 / 60);
renderer.render(scene, camera);
document.getElementById("info")!.textContent =
    `triangles ${renderer.info.render.triangles} (incl. shadow pass)  calls ${renderer.info.render.calls}`;
let triangles = 0;
exterior.group.traverse((object) => {
    if (object instanceof Mesh) {
        const geometry = object.geometry;
        triangles += (geometry.index?.count ?? geometry.getAttribute("position").count) / 3;
    }
});
document.getElementById("info")!.textContent += `  model ${triangles}`;
renderer.setAnimationLoop(() => renderer.render(scene, camera));
