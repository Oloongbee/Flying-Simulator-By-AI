/** Glareshield hood, its front face and the trim that closes the corners beside the panel. */
import { Triple, tube } from "../cockpit/geometry";
import type { Deck } from "./deck";
import { beam, panelQuad } from "./shell";
import type { Surface } from "./surface";

export const LIP_HEIGHT = -0.2;
export const FACE_BOTTOM = -0.29;
export const FACE_STATION = -0.7;
export const PANEL_HALF_WIDTH = 0.84;

export function createGlareshield(deck: Deck, sill: Triple[], panelBottom: number): Surface {
    const { batch, materials } = deck;
    for (const side of [-1, 1]) {
        const at = ([x, y, z]: Triple): Triple => [x * side, y, z];
        const corner: Triple = at([PANEL_HALF_WIDTH, LIP_HEIGHT, FACE_STATION]);
        const outer: Triple = at([1.13, -0.27, -0.52]);
        const front = at(sill[1]);
        const centre: Triple = [0, LIP_HEIGHT + 0.003, FACE_STATION];
        batch.add(panelQuad(centre, corner, front, at(sill[0])), materials.glareshield);
        batch.add(panelQuad(corner, outer, front, front), materials.glareshield);
        batch.add(
            panelQuad(
                [corner[0], panelBottom, corner[2]],
                [outer[0], panelBottom, outer[2]],
                outer,
                corner
            ),
            materials.panel
        );
        batch.add(
            tube([centre, [corner[0] * 0.6, centre[1], FACE_STATION], corner, outer], 0.011, 36),
            materials.glareshield
        );
        batch.add(beam(at([0.86, FACE_BOTTOM, -0.74]), corner, 0.03, 0.02), materials.panel);
    }
    batch.add(
        panelQuad(
            [-PANEL_HALF_WIDTH, FACE_BOTTOM, -0.765],
            [PANEL_HALF_WIDTH, FACE_BOTTOM, -0.765],
            [PANEL_HALF_WIDTH, FACE_BOTTOM, FACE_STATION],
            [-PANEL_HALF_WIDTH, FACE_BOTTOM, FACE_STATION]
        ),
        materials.plastic
    );
    return deck.surface({
        from: [FACE_BOTTOM, FACE_STATION],
        to: [LIP_HEIGHT - 0.005, FACE_STATION],
        width: PANEL_HALF_WIDTH * 2,
        density: 1650,
    });
}
