/** A320 centre pedestal: system display, control units, thrust quadrant and radios. */
import type { Triple } from "../cockpit/geometry";
import type { CockpitOptions } from "../cockpit-options";
import type { Deck } from "../flightdeck/deck";
import { LAMP } from "../flightdeck/indicators";
import {
    createFlapLever,
    createParkingBrake,
    createSpeedBrake,
    createTrimWheels,
    tip,
} from "../flightdeck/levers";
import { createControlUnit, createRadioPanel } from "../flightdeck/radios";
import { createScreens } from "../flightdeck/screens";
import { beam, panelQuad } from "../flightdeck/shell";
import type { Surface } from "../flightdeck/surface";
import { createThrustQuadrant } from "../flightdeck/thrust";

const HALF_WIDTH = 0.265;
const TOP = -0.685;
const LEVER_PIVOT: Triple = [0, -0.775, -0.22];
const LEVER_LENGTH = 0.19;
const IDLE = 0.65;
const FULL = -0.6;

export function createBody(deck: Deck, floor: number): void {
    const { batch, materials } = deck;
    for (const side of [-1, 1]) {
        const x = side * HALF_WIDTH;
        batch.add(
            panelQuad([x, floor, -0.74], [x, floor, 0.42], [x, TOP, 0.42], [x, TOP, -0.5]),
            materials.panel
        );
        batch.add(
            panelQuad([x, floor, -0.74], [x, TOP, -0.5], [x, -0.55, -0.74], [x, -0.55, -0.74]),
            materials.panel
        );
        batch.add(beam([x, -0.55, -0.74], [x, TOP, -0.5], 0.018), materials.darkMetal);
        batch.add(beam([x, TOP, -0.5], [x, TOP, 0.42], 0.018), materials.darkMetal);
    }
    batch.add(
        panelQuad(
            [-HALF_WIDTH, floor, 0.42],
            [HALF_WIDTH, floor, 0.42],
            [HALF_WIDTH, TOP, 0.42],
            [-HALF_WIDTH, TOP, 0.42]
        ),
        materials.panel
    );
}

function createEngineMasters(deck: Deck, surface: Surface): void {
    const station = (z: number) => surface.point(0, 0).z - z;
    const y = station(0.035);
    const { paint } = surface;
    paint.text(0, y + 0.045, "ENG MASTER", 0.012);
    paint.text(0, y - 0.052, "MODE  CRANK  NORM  IGN", 0.008);
    for (const [engine, side] of [-1, 1].entries()) {
        const x = side * 0.05;
        paint.rect(x, y, 0.05, 0.06, "#2a2d31", 0.005);
        paint.text(x - side * 0.002, y + 0.022, `${engine + 1}  ON`, 0.009);
        paint.text(x, y - 0.022, "OFF", 0.009);
        deck.indicators.toggle(surface, x, y, ({ state }) => {
            const spool = state.engines[engine];
            return spool.running || spool.cranking;
        });
        deck.indicators.lamp(surface, x, y - 0.038, 0.02, 0.007, 0.001, ({ state }) =>
            state.engines[engine].cranking ? LAMP.amber : LAMP.off
        );
        const zone = deck.hit([0.055, 0.05, 0.07], surface.triple(x, y, 0.02));
        deck.controls.push({
            label: `${engine + 1} 号发动机主电门：按住起动`,
            object: zone,
            interaction: "hold",
            onHold: (active) => ({ kind: "holdStarter", active }),
        });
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
    createScreens(deck, "airbus", options, [
        { kind: "system", surface: forward, x: 0, y: 0, size: 0.166 },
    ]);
    for (const side of [-1, 1]) {
        createControlUnit(deck, forward, side * 0.182, 0, [
            ["INIT", "1/2"],
            ["CO RTE", "FROM/TO"],
            ["QY001", "ZQQY/ZQQY"],
            ["ALTN", "FLT NBR"],
            ["NONE", "SIM320"],
            ["COST INDEX", "CRZ FL"],
            ["30", "FL350"],
        ]);
    }

    const quadrant = deck.surface({
        from: [TOP, 0.42],
        to: [TOP, -0.5],
        width: HALF_WIDTH * 2,
        density: 1600,
    });
    const station = (z: number) => quadrant.point(0, 0).z - z;
    const { paint } = quadrant;
    const detent = (part: number) => {
        const angle = IDLE + (FULL - IDLE) * part;
        return station(LEVER_PIVOT[2] + tip(LEVER_LENGTH, angle)[1]);
    };
    for (const side of [-1, 1]) {
        paint.rect(side * 0.043, station(-0.215), 0.016, 0.26, "#0b0c0e", 0.004);
    }
    for (const [text, part] of [
        ["TOGA", 1],
        ["FLX MCT", 0.87],
        ["CL", 0.73],
        ["0 IDLE", 0],
    ] as [string, number][]) {
        paint.line(-0.1, detent(part), 0.1, detent(part), "#c8ccd2", 0.0016);
        paint.text(0.098, detent(part) + 0.008, text, 0.01, "#eeeee6", "center");
        paint.text(-0.098, detent(part) + 0.008, text, 0.01);
    }
    createThrustQuadrant(deck, {
        pivot: LEVER_PIVOT,
        offsets: [-0.043, 0.043],
        length: LEVER_LENGTH,
        idle: IDLE,
        full: FULL,
        grip: 0.066,
    });
    createTrimWheels(deck, [0, -0.73, -0.2], 0.148, 0.085);
    for (const side of [-1, 1]) {
        for (const [mark, z] of [
            ["DN", -0.3],
            ["0", -0.2],
            ["UP", -0.1],
        ] as [string, number][]) {
            paint.text(side * 0.175, station(z), mark, 0.009);
        }
    }
    paint.text(-0.215, station(-0.245), "SPEED BRAKE", 0.009);
    paint.text(-0.215, station(-0.225), "RET", 0.009);
    paint.rect(-0.215, station(-0.12), 0.014, 0.17, "#0b0c0e", 0.004);
    paint.text(-0.215, station(-0.012), "FULL", 0.009);
    createSpeedBrake(deck, [-0.215, -0.745, -0.14], 0.13);
    paint.text(0.215, station(-0.27), "FLAPS", 0.012);
    createFlapLever(
        deck,
        {
            surface: quadrant,
            x: 0.208,
            pivot: [0.208, -0.755, -0.12],
            length: 0.14,
            gates: ["0", "1", "2", "3", "FULL"],
        },
        [0, 10, 15, 20, 35]
    );
    createEngineMasters(deck, quadrant);
    createParkingBrake(deck, quadrant, 0.17, station(0.1));
    paint.text(-0.16, station(0.1), "RUDDER TRIM", 0.009);
    quadrant.knob(
        deck.batch,
        deck.materials.plastic,
        deck.materials.white,
        -0.16,
        station(0.13),
        0.018
    );
    createRadioPanel(deck, quadrant, -0.125, station(0.22), "VHF 1", ["118.100", "121.800"]);
    createRadioPanel(deck, quadrant, 0.125, station(0.22), "VHF 2", ["127.600", "124.350"]);
    createRadioPanel(deck, quadrant, -0.125, station(0.345), "ILS / VOR", ["110.30", "113.50"]);
    createRadioPanel(deck, quadrant, 0.125, station(0.345), "ATC / TCAS", ["2000", "7000"]);
}
