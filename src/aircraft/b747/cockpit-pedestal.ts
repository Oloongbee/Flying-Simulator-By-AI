/** 747 control stand: lower display, control units, four thrust levers, fuel switches, radios. */
import { box, Triple } from "../cockpit/geometry";
import type { CockpitOptions } from "../cockpit-options";
import { clamp, Deck } from "../flightdeck/deck";
import { createFlapLever, createParkingBrake, createSpeedBrake, tip } from "../flightdeck/levers";
import { createControlUnit, createRadioPanel } from "../flightdeck/radios";
import { createScreens } from "../flightdeck/screens";
import { beam, panelQuad } from "../flightdeck/shell";
import type { Surface } from "../flightdeck/surface";
import { createThrustQuadrant } from "../flightdeck/thrust";

const HALF_WIDTH = 0.265;
const TOP = -0.685;
const LEVER_PIVOT: Triple = [0, -0.795, -0.2];
const LEVER_LENGTH = 0.24;

function createBody(deck: Deck, floor: number): void {
    const { batch, materials } = deck;
    for (const side of [-1, 1]) {
        const x = side * HALF_WIDTH;
        batch.add(
            panelQuad([x, floor, -0.74], [x, floor, 0.46], [x, TOP, 0.46], [x, TOP, -0.5]),
            materials.panel
        );
        batch.add(
            panelQuad([x, floor, -0.74], [x, TOP, -0.5], [x, -0.55, -0.74], [x, -0.55, -0.74]),
            materials.panel
        );
        batch.add(beam([x, -0.55, -0.74], [x, TOP, -0.5], 0.02), materials.plastic);
        batch.add(beam([x, TOP, -0.5], [x, TOP, 0.46], 0.02), materials.plastic);
    }
    batch.add(
        panelQuad(
            [-HALF_WIDTH, floor, 0.46],
            [HALF_WIDTH, floor, 0.46],
            [HALF_WIDTH, TOP, 0.46],
            [-HALF_WIDTH, TOP, 0.46]
        ),
        materials.panel
    );
}

function createFuelSwitches(deck: Deck, surface: Surface, y: number): void {
    const { paint } = surface;
    paint.text(0, y + 0.047, "FUEL CONTROL", 0.012);
    paint.text(0, y - 0.052, "RUN  /  CUTOFF", 0.009);
    for (let engine = 0; engine < 4; engine++) {
        const x = (engine - 1.5) * 0.045;
        paint.rect(x, y, 0.038, 0.066, "#2a2d31", 0.005);
        paint.text(x, y + 0.023, String(engine + 1), 0.011);
        deck.indicators.toggle(surface, x, y - 0.004, ({ state }) => {
            const spool = state.engines[engine];
            return spool.running || spool.cranking;
        });
        deck.indicators.lamp(surface, x, y - 0.025, 0.018, 0.006, 0.001, ({ state }) =>
            state.engines[engine].cranking ? 0xffa618 : 0x101213
        );
        deck.controls.push({
            label: `${engine + 1} 号发动机燃油控制电门：按住起动`,
            object: deck.hit([0.042, 0.05, 0.07], surface.triple(x, y, 0.02)),
            interaction: "hold",
            onHold: (active) => ({ kind: "holdStarter", active }),
        });
    }
}

/** Stabiliser trim scales with moving pointers, outboard of the thrust levers. */
function createTrimIndicator(deck: Deck, surface: Surface, station: (z: number) => number): void {
    const { materials } = deck;
    const { paint } = surface;
    const centre = -0.19;
    for (const side of [-1, 1]) {
        const x = side * 0.135;
        paint.rect(x, station(centre), 0.038, 0.19, "#0e0f11", 0.004);
        paint.rect(x + side * 0.004, station(centre), 0.008, 0.07, "#2f8a45");
        for (let unit = 0; unit <= 15; unit += 3) {
            const y = station(centre - 0.085 + (unit / 15) * 0.17);
            paint.line(x - 0.008, y, x + 0.008, y);
            paint.text(x - side * 0.035, y, String(unit), 0.009);
        }
        paint.text(x, station(centre - 0.11), "STAB TRIM", 0.009);
    }
    const pointers = deck.moving([0, TOP + 0.008, centre], (batch) => {
        for (const side of [-1, 1]) {
            batch.add(box(0.036, 0.01, 0.01, 0.003), materials.white, [side * 0.135, 0, 0]);
        }
    });
    deck.updaters.push(({ controls }) => {
        // Nose-up trim moves the pointer aft, as on the real stand.
        pointers.position.z = centre + clamp(controls.elevatorTrim, -1, 1) * 0.085;
    });
    for (const side of [-1, 1]) {
        deck.drag(
            "安定面配平：向上拖动机头下俯，向下拖动机头上仰",
            deck.hit([0.045, 0.03, 0.2], [side * 0.135, TOP + 0.01, centre]),
            (amount) => ({ kind: "changeTrim", delta: -amount * 0.5 }),
            (step) => ({ kind: "changeTrim", delta: -step * 0.02 })
        );
    }
}

export function createPedestal(deck: Deck, options: CockpitOptions, floor: number): void {
    createBody(deck, floor);
    const forward = deck.surface({
        from: [TOP, -0.5],
        to: [-0.55, -0.74],
        width: HALF_WIDTH * 2,
        density: 1600,
    });
    createScreens(deck, "boeing", options, [
        { kind: "system", surface: forward, x: 0, y: 0, size: 0.166 },
    ]);
    for (const side of [-1, 1]) {
        createControlUnit(deck, forward, side * 0.182, 0, [
            ["IDENT", "1/1"],
            ["MODEL", "ENGINES"],
            ["747-400", "CF6-80C2"],
            ["NAV DATA", "ACTIVE"],
            ["SIM2612001", "25DEC"],
            ["DRAG/FF", ""],
            ["<INDEX", "POS INIT>"],
        ]);
    }

    const quadrant = deck.surface({
        from: [TOP, 0.46],
        to: [TOP, -0.5],
        width: HALF_WIDTH * 2,
        density: 1600,
    });
    const station = (z: number) => quadrant.point(0, 0).z - z;
    const { paint } = quadrant;
    const offsets = [-0.069, -0.023, 0.023, 0.069];
    for (const x of offsets) paint.rect(x, station(-0.2), 0.015, 0.3, "#0b0c0e", 0.004);
    for (const [text, angle] of [
        ["MAX", -0.55],
        ["IDLE", 0.55],
    ] as [string, number][]) {
        const y = station(LEVER_PIVOT[2] + tip(LEVER_LENGTH, angle)[1]);
        paint.text(0, y + 0.014, text, 0.01);
        paint.line(-0.095, y, 0.095, y, "#d8d2c4", 0.0016);
    }
    createThrustQuadrant(deck, {
        pivot: LEVER_PIVOT,
        offsets,
        length: LEVER_LENGTH,
        idle: 0.55,
        full: -0.55,
        grip: 0.038,
    });
    createTrimIndicator(deck, quadrant, station);
    paint.text(-0.215, station(-0.3), "SPD BRAKE", 0.01);
    paint.rect(-0.215, station(-0.14), 0.014, 0.19, "#0b0c0e", 0.004);
    paint.text(-0.215, station(-0.25), "DN", 0.009);
    paint.text(-0.215, station(-0.03), "UP", 0.009);
    createSpeedBrake(deck, [-0.215, -0.755, -0.16], 0.15);
    paint.text(0.21, station(-0.3), "FLAP", 0.012);
    createFlapLever(
        deck,
        {
            surface: quadrant,
            x: 0.195,
            pivot: [0.195, -0.775, -0.14],
            length: 0.17,
            gates: ["UP", "1", "5", "10", "20", "25", "30"],
        },
        [0, 1, 5, 10, 20, 25, 30]
    );
    createFuelSwitches(deck, quadrant, station(0.06));
    createParkingBrake(deck, quadrant, -0.175, station(0.08));
    createRadioPanel(deck, quadrant, -0.125, station(0.2), "VHF L", ["118.100", "121.800"]);
    createRadioPanel(deck, quadrant, 0.125, station(0.2), "VHF R", ["127.600", "124.350"]);
    createRadioPanel(deck, quadrant, -0.125, station(0.325), "NAV / ILS", ["110.30", "113.50"]);
    createRadioPanel(deck, quadrant, 0.125, station(0.325), "XPDR", ["2000", "7000"]);
    paint.text(0, station(0.42), "AILERON TRIM      RUDDER TRIM", 0.01);
    for (const x of [-0.08, 0.08]) {
        quadrant.knob(
            deck.batch,
            deck.materials.plastic,
            deck.materials.white,
            x,
            station(0.445),
            0.02
        );
    }
}
