// Flight deck structure: floor, walls, windshield frame, roof, glareshield, seats.
import { DoubleSide, Mesh, type Material, type MeshStandardMaterial } from "three";
import { box, cylinder, tube, type Triple } from "../cockpit/geometry.ts";
import type { Pane } from "../cockpit/window-light.ts";
import { PANEL_Z, quad, type Deck } from "./deck-context.ts";

const FLOOR = -0.6;
const SILL = 0.38;
const REAR = -2.45;

/** Returns the corners of the window panes. */
export function buildShell(deck: Deck): Pane[] {
    const { batch, materials } = deck;
    const sided = <T extends Material>(source: T): T => {
        const copy = source.clone() as T;
        copy.side = DoubleSide;
        copy.userData = source.userData;
        return copy;
    };
    const wall = sided(materials.vinyl);
    const lower = sided(materials.vinyl);
    const roof = sided(materials.headliner);
    const carpet = sided(materials.carpet);
    const shade = sided(materials.glareshield);
    const face = (material: Material, a: Triple, b: Triple, c: Triple, d: Triple) =>
        batch.add(quad(a, b, c, d), material);

    face(
        carpet,
        [-0.72, FLOOR, -4.35],
        [0.72, FLOOR, -4.35],
        [0.72, FLOOR, REAR],
        [-0.72, FLOOR, REAR]
    );
    // Footwell bulkhead.
    face(
        lower,
        [-0.66, FLOOR, -4.3],
        [0.66, FLOOR, -4.3],
        [0.66, 0.33, -4.24],
        [-0.66, 0.33, -4.24]
    );

    const glass: Pane[] = [];
    for (const side of [-1, 1]) {
        const at = (x: number, y: number, z: number): Triple => [side * x, y, z];
        // Side wall below the window sill, narrowing towards the nose.
        face(
            wall,
            at(0.7, -0.1, -3.85),
            at(0.7, -0.1, REAR),
            at(0.7, SILL, REAR),
            at(0.7, SILL, -3.85)
        );
        face(
            lower,
            at(0.7, FLOOR, -3.85),
            at(0.7, FLOOR, REAR),
            at(0.7, -0.1, REAR),
            at(0.7, -0.1, -3.85)
        );
        face(
            wall,
            at(0.61, FLOOR, -4.3),
            at(0.7, FLOOR, -3.85),
            at(0.7, SILL, -3.85),
            at(0.61, 0.35, -4.08)
        );
        // Sill, upper rail and window posts.
        batch.add(
            tube([at(0.61, 0.352, -4.08), at(0.695, SILL, -3.82), at(0.7, SILL, -2.6)], 0.016),
            materials.vinyl
        );
        batch.add(
            tube([at(0.64, 0.82, -3.7), at(0.66, 0.84, -3.2), at(0.67, 0.84, -2.62)], 0.022),
            materials.vinyl
        );
        batch.add(tube([at(0.61, 0.345, -4.09), at(0.645, 0.825, -3.7)], 0.02, 2), materials.vinyl);
        batch.add(tube([at(0.7, SILL, -2.62), at(0.67, 0.84, -2.62)], 0.028, 2), materials.vinyl);
        // Wall aft of the side window and the strip above it up to the roof.
        face(
            wall,
            at(0.7, SILL, -2.62),
            at(0.7, SILL, REAR),
            at(0.67, 0.86, REAR),
            at(0.67, 0.84, -2.62)
        );
        face(
            roof,
            at(0.64, 0.82, -3.7),
            at(0.45, 0.9, -3.62),
            at(0.45, 0.94, REAR),
            at(0.67, 0.86, REAR)
        );
        // Roof halves.
        face(
            roof,
            at(0, 0.815, -3.82),
            at(0.64, 0.82, -3.7),
            at(0.45, 0.9, -3.62),
            at(0, 0.91, -3.66)
        );
        face(
            roof,
            at(0, 0.91, -3.66),
            at(0.45, 0.9, -3.62),
            at(0.45, 0.94, REAR),
            at(0, 0.95, REAR)
        );
        batch.add(tube([at(0, 0.815, -3.82), at(0.645, 0.822, -3.7)], 0.02, 2), materials.vinyl);
        // Windshield wiper resting on the lower frame.
        batch.add(
            tube([at(0.1, 0.345, -4.23), at(0.38, 0.39, -4.15)], 0.005, 2),
            materials.darkMetal
        );
        glass.push(
            [
                at(0, 0.33, -4.27),
                at(0.61, 0.35, -4.085),
                at(0.645, 0.82, -3.71),
                at(0, 0.81, -3.83),
            ],
            [
                at(0.705, SILL, -3.85),
                at(0.705, SILL, -2.62),
                at(0.675, 0.84, -2.62),
                at(0.65, 0.82, -3.69),
            ]
        );

        // Glareshield deck, falling away towards the windshield, and its lip.
        face(
            shade,
            at(0, 0.39, -3.965),
            at(0.69, 0.39, -3.965),
            at(0.61, 0.348, -4.085),
            at(0, 0.325, -4.28)
        );
        face(
            shade,
            at(0.69, 0.39, -3.965),
            at(0.7, SILL, -3.85),
            at(0.61, 0.348, -4.085),
            at(0.61, 0.348, -4.085)
        );
        face(
            shade,
            at(0, 0.325, -3.965),
            at(0.69, 0.325, -3.965),
            at(0.69, 0.39, -3.965),
            at(0, 0.39, -3.965)
        );
        face(
            shade,
            at(0, 0.325, -3.965),
            at(0.69, 0.325, -3.965),
            at(0.66, 0.325, PANEL_Z),
            at(0, 0.325, PANEL_Z)
        );
        batch.add(
            tube([at(0, 0.388, -3.964), at(0.69, 0.388, -3.964)], 0.008, 2),
            materials.leather
        );

        buildSeat(deck, side * 0.3);
        // Side console with armrest and cup holder.
        batch.add(box(0.1, 0.05, 0.8, 0.015), materials.plastic, at(0.65, 0.02, -3.4));
        batch.add(box(0.07, 0.035, 0.34, 0.015), materials.leather, at(0.667, 0.18, -3.15));
        batch.add(cylinder(0.035, 0.035, 0.03, 20), materials.darkMetal, at(0.64, 0.05, -3.65));
    }
    batch.add(
        tube(
            [
                [0, 0.327, -4.275],
                [0, 0.813, -3.825],
            ],
            0.019,
            2
        ),
        materials.vinylDark
    );
    // Compass on the centre post.
    batch.add(box(0.04, 0.028, 0.025, 0.009), materials.plastic, [0, 0.768, -3.85]);

    // Cabin partition with its doorway and curtain.
    face(wall, [-0.71, FLOOR, REAR], [0.71, FLOOR, REAR], [0.67, 0.86, REAR], [-0.67, 0.86, REAR]);
    face(wall, [-0.67, 0.86, REAR], [0.67, 0.86, REAR], [0.45, 0.96, REAR], [-0.45, 0.96, REAR]);
    batch.add(box(0.42, 1.34, 0.02), materials.leather, [0, 0.07, REAR - 0.012]);
    for (let fold = -3; fold <= 3; fold++) {
        batch.add(cylinder(0.018, 0.024, 1.3, 8), materials.carpet, [
            fold * 0.056,
            0.07,
            REAR - 0.02,
        ]);
    }

    // Light scattered inside the cabin, which the sun and sky lamps alone do not reach.
    const lifted = [roof, wall, materials.vinyl] as MeshStandardMaterial[];
    for (const material of lifted) material.emissive.copy(material.color);
    deck.updaters.push(({ lighting }) => {
        for (const material of lifted) {
            material.emissiveIntensity = 0.06 * (1 - lighting.nightFactor);
        }
    });

    for (const pane of glass) {
        const geometry = quad(...pane);
        const mesh = new Mesh(geometry, sided(materials.glass));
        mesh.renderOrder = 5;
        deck.group.add(mesh);
    }
    return glass;
}

function buildSeat(deck: Deck, x: number): void {
    const { batch, materials } = deck;
    batch.add(box(0.36, 0.09, 0.4, 0.035), materials.leather, [x, -0.3, -3.22]);
    batch.add(box(0.36, 0.56, 0.09, 0.04), materials.leather, [x, -0.02, -2.97], [0.14, 0, 0]);
    batch.add(box(0.2, 0.15, 0.07, 0.03), materials.leather, [x, 0.36, -2.9], [0.1, 0, 0]);
    batch.add(box(0.3, 0.25, 0.3, 0.02), materials.darkMetal, [x, -0.47, -3.18]);
    for (const side of [-1, 1]) {
        batch.add(box(0.05, 0.05, 0.3, 0.02), materials.plastic, [x + side * 0.2, -0.08, -3.1]);
        batch.add(
            box(0.045, 0.34, 0.006),
            materials.stitch,
            [x + side * 0.09, 0.02, -3.025],
            [0.14, 0, 0]
        );
    }
}
