/** Floor, side trim, seats, headliner, sun visors, pedestal and magnetic compass. */
import { CylinderGeometry, DoubleSide, Mesh, MeshBasicMaterial } from "three";
import type { Updater } from "./flight-instruments";
import { PanelContext } from "./gauge";
import { box, cylinder, mesh, tube } from "./geometry";
import { colorTexture, createCanvas } from "./textures";

function createSeats({ batch, materials }: PanelContext): void {
    for (const x of [-0.27, 0.27]) {
        batch.add(box(0.4, 0.11, 0.4, 0.045), materials.leather, [x, -0.37, -0.02], [0.07, 0, 0]);
        batch.add(box(0.4, 0.58, 0.1, 0.045), materials.leather, [x, -0.07, 0.23], [0.16, 0, 0]);
        batch.add(
            box(0.2, 0.46, 0.04, 0.018),
            materials.vinylDark,
            [x, -0.08, 0.175],
            [0.16, 0, 0]
        );
        batch.add(box(0.21, 0.13, 0.08, 0.03), materials.leather, [x, 0.3, 0.31], [0.1, 0, 0]);
        for (const side of [-1, 1]) {
            batch.add(
                box(0.07, 0.5, 0.11, 0.03),
                materials.vinylDark,
                [x + side * 0.175, -0.1, 0.21],
                [0.16, 0, 0]
            );
            batch.add(box(0.03, 0.025, 0.7), materials.darkMetal, [x + side * 0.14, -0.6, 0.05]);
            batch.add(box(0.025, 0.19, 0.025), materials.darkMetal, [x + side * 0.15, -0.51, 0.08]);
        }
        // Seat belt.
        batch.add(box(0.045, 0.006, 0.3), materials.plastic, [x + 0.17, -0.3, 0.02], [0.2, 0.3, 0]);
        batch.add(box(0.055, 0.012, 0.04, 0.004), materials.metal, [x + 0.13, -0.295, -0.1]);
    }
}

function createSides({ batch, materials }: PanelContext): void {
    for (const side of [-1, 1]) {
        const x = side * 0.513;
        // Door panel up to the window sill, with a map pocket and armrest.
        batch.add(box(0.022, 0.66, 1.15, 0.008), materials.vinyl, [x, -0.26, -0.25]);
        batch.add(box(0.03, 0.035, 1.15, 0.012), materials.vinylDark, [
            x - side * 0.008,
            0.075,
            -0.25,
        ]);
        batch.add(box(0.07, 0.045, 0.36, 0.018), materials.leather, [
            x - side * 0.035,
            -0.13,
            -0.08,
        ]);
        batch.add(box(0.03, 0.14, 0.42, 0.01), materials.vinylDark, [
            x - side * 0.02,
            -0.42,
            -0.35,
        ]);
        batch.add(box(0.012, 0.02, 0.09, 0.005), materials.metal, [x - side * 0.02, -0.02, -0.28]);
        // Kick panel forward of the door.
        batch.add(box(0.02, 0.62, 0.22, 0.006), materials.vinylDark, [x, -0.32, -0.93]);
        // Door posts.
        batch.add(box(0.03, 0.54, 0.05, 0.012), materials.headliner, [side * 0.515, 0.33, 0.34]);
    }
}

function createOverhead({ batch, materials }: PanelContext): void {
    batch.add(box(0.98, 0.02, 1.55, 0.008), materials.headliner, [0, 0.617, 0.37]);
    batch.add(box(1.0, 0.035, 0.05, 0.015), materials.headliner, [0, 0.605, -0.39]);
    batch.add(box(0.09, 0.012, 0.06, 0.005), materials.plastic, [0, 0.603, -0.14]);
    for (const x of [-0.28, 0.28]) {
        // Sun visors folded up against the headliner.
        batch.add(
            box(0.3, 0.012, 0.11, 0.005),
            materials.vinylDark,
            [x, 0.588, -0.3],
            [-0.08, 0, 0]
        );
        batch.add(
            cylinder(0.004, 0.004, 0.32, 8),
            materials.metal,
            [x, 0.592, -0.358],
            [0, 0, Math.PI / 2]
        );
        // Grab handle and air vent.
        batch.add(
            tube(
                [
                    [x * 1.7, 0.6, -0.12],
                    [x * 1.62, 0.56, -0.09],
                    [x * 1.62, 0.56, 0.02],
                    [x * 1.7, 0.6, 0.05],
                ],
                0.008,
                16
            ),
            materials.vinylDark
        );
    }
}

function createFloor({ batch, materials }: PanelContext): void {
    batch.add(box(1.03, 0.02, 1.85, 0), materials.carpet, [0, -0.612, -0.1]);
    batch.add(box(1.02, 0.5, 0.02), materials.carpet, [0, -0.53, -1.04]);
    // Centre tunnel and pedestal below the panel.
    batch.add(box(0.17, 0.09, 0.95, 0.02), materials.carpet, [0.01, -0.58, -0.33]);
    batch.add(
        box(0.15, 0.3, 0.07, 0.015),
        materials.vinylDark,
        [0.01, -0.45, -0.77],
        [-0.12, 0, 0]
    );
    batch.add(box(0.16, 0.012, 0.09, 0.005), materials.paint, [0.01, -0.305, -0.775]);
}

function createCompass(context: PanelContext): Updater {
    const { group, batch, materials } = context;
    const [y, z] = [0.53, -0.46];
    const [canvas, draw] = createCanvas(1024, 96);
    draw.fillStyle = "#0b0c0d";
    draw.fillRect(0, 0, 1024, 96);
    draw.fillStyle = "#f1eee2";
    draw.textAlign = "center";
    draw.textBaseline = "middle";
    draw.font = "bold 40px Arial";
    const names: Record<number, string> = { 0: "N", 90: "E", 180: "S", 270: "W" };
    for (let degrees = 0; degrees < 360; degrees += 10) {
        // Headings decrease to the right, as on a real wet compass.
        const u = (((-degrees / 360) % 1) + 1) % 1;
        for (const offset of [0, 1024]) {
            draw.fillRect(u * 1024 + offset - 2, 60, 4, 30);
            if (degrees % 30 === 0) {
                draw.fillText(names[degrees] ?? String(degrees / 10), u * 1024 + offset, 32);
            }
        }
    }
    const texture = colorTexture(canvas);
    const card: Mesh = mesh(
        new CylinderGeometry(0.03, 0.03, 0.026, 40, 1, true),
        new MeshBasicMaterial({ map: texture, color: 0x9a9a9a, side: DoubleSide }),
        [0, y, z]
    );
    group.add(card);
    batch.add(cylinder(0.035, 0.033, 0.012, 24), materials.plastic, [0, y + 0.02, z]);
    batch.add(cylinder(0.033, 0.026, 0.014, 24), materials.plastic, [0, y - 0.021, z]);
    batch.add(box(0.0016, 0.03, 0.0016), materials.white, [0, y, z + 0.032]);
    // Mounting stem running back and up to the windscreen header.
    batch.add(
        tube(
            [
                [0, y + 0.024, z],
                [0, y + 0.07, z + 0.012],
                [0, 0.65, z + 0.08],
            ],
            0.006,
            12
        ),
        materials.plastic
    );
    return ({ state }) => {
        card.rotation.y = (state.heading * Math.PI) / 180;
    };
}

export function createCabin(context: PanelContext): Updater {
    createFloor(context);
    createSides(context);
    createSeats(context);
    createOverhead(context);
    return createCompass(context);
}
