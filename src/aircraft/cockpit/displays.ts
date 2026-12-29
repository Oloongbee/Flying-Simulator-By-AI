/** Moving map, radio stack and annunciator panel: the few canvases that change at run time. */
import { MeshBasicMaterial, PlaneGeometry } from "three";
import type { Airport, CockpitUpdate } from "../../core/types";
import type { Updater } from "./flight-instruments";
import { FONT, PanelContext } from "./gauge";
import { box, knob, mesh } from "./geometry";
import { STACK_X } from "./layout";
import { colorTexture, createCanvas } from "./textures";

function screen(
    context: PanelContext,
    width: number,
    height: number,
    x: number,
    y: number,
    pixels: number
) {
    const [canvas, draw] = createCanvas(pixels, Math.round((pixels * height) / width));
    const texture = colorTexture(canvas);
    context.group.add(
        mesh(new PlaneGeometry(width, height), new MeshBasicMaterial({ map: texture }), [
            x,
            y,
            -0.787,
        ])
    );
    return { canvas, draw, texture };
}

function drawMap(
    draw: CanvasRenderingContext2D,
    update: CockpitUpdate,
    map: HTMLCanvasElement,
    extent: number
): void {
    const { state, navigation, airports } = update;
    const width = draw.canvas.width;
    const height = draw.canvas.height;
    const originX = width / 2;
    const originY = height * 0.64;
    const pixelsPerMetre = height / 7000;
    draw.fillStyle = "#06101c";
    draw.fillRect(0, 0, width, height);
    draw.save();
    draw.translate(originX, originY);
    draw.rotate((-state.heading * Math.PI) / 180);
    draw.scale(pixelsPerMetre, pixelsPerMetre);
    draw.translate(-state.position.x, -state.position.z);
    draw.drawImage(map, -extent / 2, -extent / 2, extent, extent);
    for (const airport of airports) drawRunway(draw, airport, pixelsPerMetre);
    if (update.route) {
        draw.strokeStyle = "#ff5bf0";
        draw.lineWidth = 5 / pixelsPerMetre;
        draw.beginPath();
        for (const point of update.route) draw.lineTo(point.east, point.south);
        draw.stroke();
    }
    draw.restore();

    draw.fillStyle = "#fff";
    draw.strokeStyle = "#000";
    draw.lineWidth = 2;
    draw.beginPath();
    for (const [x, y] of [
        [0, -20],
        [4, -8],
        [20, 0],
        [20, 5],
        [4, 2],
        [3, 14],
        [9, 18],
        [-9, 18],
        [-3, 14],
        [-4, 2],
        [-20, 5],
        [-20, 0],
        [-4, -8],
    ]) {
        draw.lineTo(originX + x, originY + y);
    }
    draw.closePath();
    draw.fill();
    draw.stroke();

    draw.fillStyle = "rgba(0,0,0,0.82)";
    draw.fillRect(0, 0, width, 70);
    draw.fillRect(0, height - 40, width, 40);
    draw.textBaseline = "middle";
    draw.textAlign = "center";
    const bearing = String(Math.round((navigation.bearing + 360) % 360)).padStart(3, "0");
    const cells: [string, string][] = [
        ["GS kt", state.groundSpeed.toFixed(0)],
        ["DIS nm", navigation.distance.toFixed(1)],
        ["BRG", `${bearing}°`],
        ["TRK", `${String(Math.round((state.track + 360) % 360)).padStart(3, "0")}°`],
    ];
    cells.forEach(([label, value], index) => {
        const x = (width / cells.length) * (index + 0.5);
        draw.font = `bold 20px ${FONT}`;
        draw.fillStyle = "#cfd8dc";
        draw.fillText(label, x, 17);
        draw.font = `bold 32px ${FONT}`;
        draw.fillStyle = "#ff5bf0";
        draw.fillText(value, x, 48);
    });
    draw.font = `bold 24px ${FONT}`;
    draw.fillStyle = "#7dfc8a";
    draw.fillText(`→ ${navigation.targetName}   HDG UP`, width / 2, height - 19);
}

function drawRunway(
    draw: CanvasRenderingContext2D,
    airport: Airport,
    pixelsPerMetre: number
): void {
    const [first, second] = airport.ends;
    draw.lineWidth = Math.max(airport.runwayWidth, 7 / pixelsPerMetre);
    draw.strokeStyle = "#fff";
    draw.beginPath();
    draw.moveTo(first.threshold.x, first.threshold.z);
    draw.lineTo(second.threshold.x, second.threshold.z);
    draw.stroke();
}

function drawRadios(draw: CanvasRenderingContext2D, powered: boolean): void {
    const width = draw.canvas.width;
    const height = draw.canvas.height;
    draw.fillStyle = "#17191b";
    draw.fillRect(0, 0, width, height);
    draw.textBaseline = "middle";
    const rows = [
        { name: "COM 1", active: "118.700", standby: "121.500", color: "#7dfc8a" },
        { name: "NAV 1", active: "110.30", standby: "113.90", color: "#7dfc8a" },
        { name: "XPDR", active: "1200", standby: "ALT", color: "#ffb02e" },
        { name: "ADF", active: "  385", standby: "FRQ", color: "#ffb02e" },
    ];
    const rowHeight = height / rows.length;
    rows.forEach((row, index) => {
        const top = index * rowHeight;
        draw.strokeStyle = "#55595e";
        draw.lineWidth = 3;
        draw.strokeRect(4, top + 4, width - 8, rowHeight - 8);
        draw.fillStyle = "#050607";
        draw.fillRect(90, top + 16, 310, rowHeight - 32);
        draw.fillStyle = "#d8d8d8";
        draw.font = `bold 20px ${FONT}`;
        draw.textAlign = "left";
        draw.fillText(row.name, 16, top + rowHeight / 2);
        if (powered) {
            draw.fillStyle = row.color;
            draw.font = `bold 36px "Courier New", monospace`;
            draw.fillText(row.active, 100, top + rowHeight / 2);
            draw.font = `bold 28px "Courier New", monospace`;
            draw.fillText(row.standby, 270, top + rowHeight / 2);
        }
        for (const x of [438, 482]) {
            draw.fillStyle = "#08090a";
            draw.beginPath();
            draw.arc(x, top + rowHeight / 2, 18, 0, Math.PI * 2);
            draw.fill();
            draw.fillStyle = "#777";
            draw.fillRect(x - 2, top + rowHeight / 2 - 17, 4, 13);
        }
    });
}

const WARNINGS = [
    { text: "STALL", color: "#ff3b2f" },
    { text: "OIL PRESS", color: "#ff3b2f" },
    { text: "LOW VOLTS", color: "#ff3b2f" },
    { text: "LOW FUEL", color: "#ffb02e" },
    { text: "VAC", color: "#ffb02e" },
    { text: "PARK BRK", color: "#ffb02e" },
];

function drawWarnings(draw: CanvasRenderingContext2D, lit: number): void {
    draw.fillStyle = "#101112";
    draw.fillRect(0, 0, 384, 192);
    draw.textAlign = "center";
    draw.textBaseline = "middle";
    draw.font = `bold 30px ${FONT}`;
    WARNINGS.forEach((warning, index) => {
        const x = (index % 2) * 192 + 6;
        const y = Math.floor(index / 2) * 64 + 5;
        const on = (lit & (1 << index)) !== 0;
        draw.fillStyle = on ? warning.color : "#24211e";
        draw.fillRect(x, y, 180, 54);
        draw.fillStyle = on ? "#160300" : "#6d6a64";
        draw.fillText(warning.text, x + 90, y + 28);
    });
}

export function createDisplays(
    context: PanelContext,
    map: HTMLCanvasElement,
    extent: number
): Updater {
    const { batch, materials } = context;
    batch.add(box(0.166, 0.262, 0.012, 0.003), materials.bezel, [STACK_X, -0.014, -0.797]);
    const gps = screen(context, 0.146, 0.11, STACK_X, 0.058, 512);
    const radios = screen(context, 0.154, 0.128, STACK_X, -0.076, 512);
    // GPS soft keys.
    for (let index = 0; index < 5; index++) {
        batch.add(box(0.018, 0.006, 0.006, 0.001), materials.darkMetal, [
            STACK_X - 0.052 + index * 0.026,
            -0.003,
            -0.79,
        ]);
    }
    batch.add(knob(0.005, 0.012), materials.plastic, [STACK_X + 0.077, 0.012, -0.788]);

    const annunciators = screen(context, 0.09, 0.045, 0.174, 0.084, 384);
    batch.add(box(0.096, 0.051, 0.008, 0.002), materials.bezel, [0.174, 0.084, -0.7925]);

    let mapAge = 1;
    let radiosPowered: boolean | null = null;
    let litWarnings = -1;
    return (update) => {
        const { state, controls, delta } = update;
        const powered = state.busVoltage > 10;
        const avionics = powered && controls.switches.avionics;
        mapAge += delta;
        if (avionics !== radiosPowered) {
            radiosPowered = avionics;
            drawRadios(radios.draw, avionics);
            radios.texture.needsUpdate = true;
            mapAge = 1;
        }
        if (mapAge >= 0.2) {
            mapAge = 0;
            if (avionics) {
                drawMap(gps.draw, update, map, extent);
            } else {
                gps.draw.fillStyle = "#020304";
                gps.draw.fillRect(0, 0, gps.canvas.width, gps.canvas.height);
            }
            gps.texture.needsUpdate = true;
        }
        let lit = 0;
        if (powered) {
            if (state.stallWarning > 0.1) lit |= 1;
            if (state.engine.oilPressure < 20) lit |= 2;
            if (state.busVoltage < 24.5) lit |= 4;
            if (state.fuelLeft < 5 || state.fuelRight < 5) lit |= 8;
            if (state.engine.revolutionsPerMinute < 500) lit |= 16;
            if (controls.parkingBrake) lit |= 32;
        }
        if (lit !== litWarnings) {
            litWarnings = lit;
            drawWarnings(annunciators.draw, lit);
            annunciators.texture.needsUpdate = true;
        }
    };
}
