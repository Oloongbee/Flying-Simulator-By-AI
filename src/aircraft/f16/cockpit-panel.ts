/** Glareshield, combiner frame, upfront control panel, the two displays and standby dials. */
import {
    BufferAttribute,
    CircleGeometry,
    Mesh,
    MeshBasicMaterial,
    MeshStandardMaterial,
    PlaneGeometry,
    Vector4,
} from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import type { AutoflightCommand, AutoflightState, CockpitAction } from "../../core/types";
import type { CockpitOptions } from "../cockpit-options";
import { box, mesh, type Triple } from "../cockpit/geometry";
import { createNavigationDisplay, type CockpitDisplay } from "../displays";
import { createF16StandbyDisplay, createF16StatusDisplay } from "../displays/f16-status";
import type { Deck } from "../flightdeck/deck";
import { createGearLever, createParkingBrake } from "../flightdeck/levers";
import { LAMP } from "../flightdeck/indicators";
import { beam, panelQuad } from "../flightdeck/shell";
import type { Surface } from "../flightdeck/surface";
import { createHud } from "./hud";

/** Combiner glass relative to the eye: half width, bottom, top, station. */
export const GLASS = { half: 0.125, bottom: -0.172, top: 0.085, z: -0.6 };

export function createGlareshield(deck: Deck, eyeY: number, eyeZ: number): void {
    const { batch, materials } = deck;
    for (const [from, to] of [
        [-0.25, -0.09],
        [-0.09, 0.09],
        [0.09, 0.25],
    ]) {
        batch.add(
            panelQuad(
                [from, -0.212, -0.59],
                [to, -0.212, -0.59],
                [to, -0.2, -0.8],
                [from, -0.2, -0.8]
            ),
            materials.glareshield
        );
    }
    batch.add(beam([-0.26, -0.22, -0.592], [0.26, -0.22, -0.592], 0.024), materials.glareshield);
    // HUD base, posts and the combiner pane.
    batch.add(box(0.2, 0.035, 0.11, 0.012), materials.plastic, [0, -0.198, -0.65]);
    for (const side of [-1, 1]) {
        const x = side * (GLASS.half + 0.006);
        batch.add(
            beam([side * 0.095, -0.2, -0.62], [x, GLASS.bottom, GLASS.z], 0.01),
            materials.darkMetal
        );
        batch.add(
            beam([x, GLASS.bottom, GLASS.z], [x, GLASS.top, GLASS.z], 0.006),
            materials.darkMetal
        );
    }
    const height = GLASS.top - GLASS.bottom;
    const pane = new Mesh(
        new PlaneGeometry(GLASS.half * 2, height).translate(0, GLASS.bottom + height / 2, GLASS.z),
        new MeshStandardMaterial({
            color: 0x6fd8a0,
            transparent: true,
            opacity: 0.045,
            depthWrite: false,
            roughness: 0.05,
        })
    );
    pane.renderOrder = 10;
    deck.group.add(pane);

    const aperture = new Vector4(-GLASS.half, eyeY + GLASS.bottom, GLASS.half, eyeY + GLASS.top);
    const hud = createHud(aperture, eyeZ + GLASS.z);
    // The HUD draws directions, so its meshes need no place in the deck.
    deck.group.add(...hud.meshes);
    deck.updaters.push(hud.update);
}

const command = (value: AutoflightCommand): CockpitAction => ({
    kind: "autoflight",
    command: value,
});

function createUpfront(deck: Deck): void {
    const { batch, materials, indicators } = deck;
    batch.add(box(0.19, 0.1, 0.05, 0.008), materials.plastic, [0, -0.268, -0.6]);
    const face = deck.surface({
        from: [-0.316, -0.562],
        to: [-0.22, -0.578],
        width: 0.18,
        density: 2600,
        color: "#26282b",
    });
    const windows: [number, string, (state: AutoflightState) => number][] = [
        [-0.056, "SPD", (s) => s.targetSpeed],
        [0, "HDG", (s) => s.targetHeading],
        [0.056, "ALT", (s) => s.targetAltitude],
    ];
    for (const [x, title, value] of windows) {
        face.paint.text(x, 0.04, title, 0.009);
        indicators.readout({
            surface: face,
            x,
            y: 0.024,
            width: 0.048,
            height: 0.017,
            color: "#7dff8a",
            value: ({ autoflight }) => String(Math.round(value(autoflight))),
        });
    }
    const key = (
        x: number,
        y: number,
        text: string,
        label: string,
        action: AutoflightCommand,
        active?: (state: AutoflightState) => boolean
    ) => {
        face.paint.rect(x, y, 0.024, 0.019, "#15171a", 0.003);
        face.paint.text(x, y - 0.002, text, text.length > 2 ? 0.0075 : 0.011);
        face.raise(batch, materials.bezel, x, y, 0.024, 0.019, 0.006);
        if (active) {
            indicators.lamp(face, x, y + 0.0065, 0.014, 0.003, 0.0072, ({ autoflight }) =>
                active(autoflight) ? LAMP.green : LAMP.off
            );
        }
        deck.click(label, deck.hit([0.025, 0.021, 0.03], face.triple(x, y, 0.012)), () =>
            command(action)
        );
    };
    for (const [x, kind, step, name] of [
        [-0.056, "changeSpeed", 5, "目标速度（节）"],
        [0, "changeHeading", 5, "目标航向（度）"],
        [0.056, "changeAltitude", 500, "目标高度（英尺）"],
    ] as const) {
        key(x - 0.013, 0.001, "-", `减小${name}`, { kind, delta: -step });
        key(x + 0.013, 0.001, "+", `增大${name}`, { kind, delta: step });
    }
    key(-0.056, -0.028, "AP", "自动驾驶按钮", { kind: "toggleAutopilot" }, (s) => s.autopilot);
    key(
        -0.019,
        -0.028,
        "A/THR",
        "自动油门按钮",
        { kind: "toggleAutothrottle" },
        (s) => s.autothrottle
    );
    key(
        0.019,
        -0.028,
        "APPR",
        "进近按钮：预位航向道和下滑道",
        { kind: "armApproach" },
        (s) => s.approachArmed || s.verticalMode === "glideSlope"
    );
    key(0.043, -0.028, "VS-", "减小升降率（英尺每分钟）", {
        kind: "changeVerticalSpeed",
        delta: -100,
    });
    key(0.069, -0.028, "VS+", "增大升降率（英尺每分钟）", {
        kind: "changeVerticalSpeed",
        delta: 100,
    });
}

function screenMesh(
    deck: Deck,
    display: CockpitDisplay,
    geometry: PlaneGeometry | CircleGeometry
): void {
    const material = new MeshBasicMaterial({ map: display.texture, toneMapped: false });
    const result: Mesh = mesh(geometry, material);
    deck.group.add(result);
    deck.updaters.push((update) => {
        const powered = update.state.busVoltage > 1;
        material.color.setScalar(powered ? 1 - update.lighting.nightFactor * 0.3 : 0);
        display.update(update);
    });
}

function createDisplays(deck: Deck, panel: Surface, options: CockpitOptions): void {
    const { batch, materials } = deck;
    const size = 0.128;
    for (const side of [-1, 1]) {
        const x = side * 0.172;
        const y = 0.012;
        // Bezel with the ring of option buttons of the real displays.
        for (const edge of [-1, 1]) {
            panel.mount(
                batch,
                box(size + 0.036, 0.018, 0.012, 0.004),
                materials.bezel,
                x,
                y + edge * (size / 2 + 0.009),
                0.006
            );
            panel.mount(
                batch,
                box(0.018, size, 0.012, 0.004),
                materials.bezel,
                x + edge * (size / 2 + 0.009),
                y,
                0.006
            );
            for (let i = 0; i < 5; i++) {
                const along = (i - 2) * 0.023;
                panel.mount(
                    batch,
                    box(0.012, 0.009, 0.006, 0.002),
                    materials.darkMetal,
                    x + along,
                    y + edge * (size / 2 + 0.009),
                    0.014
                );
                panel.mount(
                    batch,
                    box(0.009, 0.012, 0.006, 0.002),
                    materials.darkMetal,
                    x + edge * (size / 2 + 0.009),
                    y + along,
                    0.014
                );
            }
        }
        const quad = new PlaneGeometry(size, size).translate(x, y, 0.004);
        quad.applyMatrix4(panel.matrix);
        screenMesh(
            deck,
            side < 0
                ? createF16StatusDisplay()
                : createNavigationDisplay({ ...options, style: "boeing" }),
            quad
        );
    }
    // Three round standby instruments on one texture.
    const dials = [-1, 0, 1].map((slot) => {
        const x = slot * 0.056;
        const y = -0.058;
        panel.knob(batch, materials.bezel, materials.bezel, x, y, 0.023, 0.002);
        const disc = new CircleGeometry(0.025, 32);
        const uv = disc.getAttribute("uv") as BufferAttribute;
        for (let i = 0; i < uv.count; i++) uv.setX(i, (uv.getX(i) + slot + 1) / 3);
        return disc.translate(x, y, 0.009).applyMatrix4(panel.matrix);
    });
    const standby = createF16StandbyDisplay();
    screenMesh(deck, standby, mergeGeometries(dials) as PlaneGeometry);
}

export function createInstrumentPanel(deck: Deck, options: CockpitOptions): void {
    const { materials, batch } = deck;
    const panel = deck.surface({
        from: [-0.44, -0.565],
        to: [-0.218, -0.597],
        width: 0.52,
        color: "#3a3f45",
    });
    createDisplays(deck, panel, options);
    createUpfront(deck);

    const lower = deck.surface({
        from: [-0.56, -0.53],
        to: [-0.44, -0.564],
        width: 0.56,
        color: "#34393f",
    });
    createGearLever(deck, lower, -0.21, 0);
    for (const [i, x] of [-0.168, -0.152, -0.136].entries()) {
        deck.indicators.lamp(lower, x, -0.03, 0.012, 0.012, 0.001, ({ state }) =>
            state.gearPosition > 0.99 ? LAMP.green : LAMP.off
        );
        lower.paint.text(x, -0.047, ["L", "N", "R"][i], 0.008);
    }
    deck.indicators.lamp(lower, -0.152, -0.01, 0.028, 0.01, 0.001, ({ state }) =>
        state.gearPosition > 0.01 && state.gearPosition < 0.99 ? LAMP.red : LAMP.off
    );
    createParkingBrake(deck, lower, -0.05, -0.01);

    // Caution panel.
    const cautions: [string, number, (u: Parameters<Deck["updaters"][number]>[0]) => boolean][] = [
        ["ENGINE", LAMP.red, ({ state }) => !state.engine.running],
        ["ELEC", LAMP.amber, ({ controls }) => !controls.switches.alternator],
        ["FUEL LOW", LAMP.amber, ({ state }) => state.fuelLeft + state.fuelRight < 120],
        ["STALL", LAMP.red, ({ state }) => state.stallWarning > 0.3],
        ["SPD BRK", LAMP.green, ({ state }) => state.spoilerPosition > 0.02],
        ["BRAKE", LAMP.red, ({ controls }) => controls.parkingBrake],
    ];
    cautions.forEach(([text, colour, on], i) => {
        const x = 0.1 + (i % 2) * 0.078;
        const y = 0.033 - Math.floor(i / 2) * 0.032;
        lower.paint.rect(x, y, 0.068, 0.025, "#101113", 0.002);
        lower.paint.text(x, y - 0.004, text, 0.009);
        deck.indicators.lamp(lower, x, y + 0.008, 0.05, 0.004, 0.001, (update) =>
            on(update) ? colour : LAMP.off
        );
    });

    // Pedestal between the knees.
    const corner: Triple[] = [
        [-0.085, -0.56, -0.53],
        [0.085, -0.56, -0.53],
        [0.085, -0.85, -0.5],
        [-0.085, -0.85, -0.5],
    ];
    batch.add(panelQuad(corner[3], corner[2], corner[1], corner[0]), materials.panel);
    batch.add(box(0.17, 0.28, 0.1, 0.01), materials.panel, [0, -0.98, -0.57]);
}
