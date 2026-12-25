/** Flight deck materials: the light aircraft set, repainted per manufacturer. */
import { DoubleSide, MeshStandardMaterial } from "three";
import { createMaterials } from "../cockpit/materials";

export interface DeckTheme {
    /** Painted panels and consoles. */
    panel: number;
    wall: number;
    ceiling: number;
    seat: number;
    /** Printing colour of panel faces. */
    face: string;
}

export function createDeckMaterials(theme: DeckTheme) {
    const base = createMaterials();
    const tint = (material: MeshStandardMaterial, color: number) => {
        const copy = material.clone();
        copy.color.set(color);
        copy.userData = { ...material.userData };
        copy.side = DoubleSide;
        return copy;
    };
    return {
        panel: tint(base.paint, theme.panel),
        wall: tint(base.vinyl, theme.wall),
        ceiling: tint(base.headliner, theme.ceiling),
        seat: tint(base.leather, theme.seat),
        carpet: tint(base.carpet, 0x33312e),
        glareshield: tint(base.glareshield, 0x101113),
        plastic: base.plastic,
        bezel: base.bezel,
        metal: base.metal,
        darkMetal: base.darkMetal,
        red: base.red,
        white: base.white,
        glass: base.glass,
    };
}

export type DeckMaterials = ReturnType<typeof createDeckMaterials>;
