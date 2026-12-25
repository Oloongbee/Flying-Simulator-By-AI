/** Overhead panel: system push-buttons plus the working light and electrical switches. */
import type { SwitchStates } from "../../core/types";
import { box } from "../cockpit/geometry";
import type { Deck } from "./deck";
import { LAMP } from "./indicators";
import type { Surface } from "./surface";

export interface OverheadSection {
    title: string;
    buttons: string[];
}

export interface OverheadSpec {
    /** Front and aft edge as [y, z]. */
    front: [number, number];
    aft: [number, number];
    width: number;
    /** Printed three to a row, front to back. */
    sections: OverheadSection[];
}

const SWITCHES: { name: keyof SwitchStates; text: string; label: string; x: number }[] = [
    { name: "strobe", text: "STROBE", label: "频闪灯开关", x: -0.3 },
    { name: "beacon", text: "BEACON", label: "防撞灯开关", x: -0.23 },
    { name: "navigationLights", text: "NAV", label: "航行灯开关", x: -0.16 },
    { name: "landingLight", text: "LAND", label: "着陆灯开关", x: -0.09 },
    { name: "battery", text: "BAT", label: "电瓶开关", x: 0.09 },
    { name: "alternator", text: "GEN", label: "发电机开关", x: 0.17 },
    { name: "avionics", text: "AVIONICS", label: "航电开关", x: 0.26 },
];

function createSwitches(deck: Deck, surface: Surface, y: number): void {
    surface.paint.text(-0.195, y + 0.055, "EXT LT", 0.016);
    surface.paint.text(0.17, y + 0.055, "ELEC", 0.016);
    surface.paint.frame(-0.195, y + 0.008, 0.3, 0.12);
    surface.paint.frame(0.175, y + 0.008, 0.26, 0.12);
    for (const item of SWITCHES) {
        surface.paint.text(item.x, y + 0.033, item.text, item.text.length > 6 ? 0.01 : 0.012);
        surface.paint.text(item.x, y - 0.037, "OFF", 0.009);
        surface.paint.disc(item.x, y, 0.012, "#24262a");
        deck.indicators.toggle(surface, item.x, y, ({ controls }) => controls.switches[item.name]);
        deck.click(
            item.label,
            deck.hit(
                [0.055, 0.07, 0.05],
                surface.triple(item.x, y, 0.02),
                deck.group,
                surface.quaternion
            ),
            () => ({ kind: "toggleSwitch", name: item.name })
        );
    }
}

export function createOverhead(deck: Deck, spec: OverheadSpec): void {
    const { batch, materials } = deck;
    const surface = deck.surface({
        from: spec.front,
        to: spec.aft,
        width: spec.width,
        density: 1500,
    });
    // Housing behind the printed face, so that it does not look like a floating sheet.
    surface.mount(
        batch,
        box(spec.width + 0.03, surface.height + 0.03, 0.06),
        materials.panel,
        0,
        0,
        -0.032
    );
    const front = -surface.height / 2;
    createSwitches(deck, surface, front + 0.09);
    const rows = Math.ceil(spec.sections.length / 3);
    const rowHeight = (surface.height - 0.2) / rows;
    const columnWidth = (spec.width - 0.04) / 3;
    spec.sections.forEach((section, index) => {
        const x = ((index % 3) - 1) * columnWidth;
        const y = front + 0.18 + Math.floor(index / 3) * rowHeight + rowHeight / 2;
        const { paint } = surface;
        paint.frame(x, y, columnWidth - 0.012, rowHeight - 0.014);
        paint.text(x, y + rowHeight / 2 - 0.028, section.title, 0.015);
        const spacing = (columnWidth - 0.03) / section.buttons.length;
        section.buttons.forEach((text, button) => {
            const across = x + (button - (section.buttons.length - 1) / 2) * spacing;
            const size = Math.min(spacing - 0.008, 0.036);
            paint.rect(across, y - 0.012, size, size, "#15171a", 0.003);
            paint.text(across, y - 0.006, text, Math.min(0.01, size / text.length / 0.65));
            paint.line(
                across - size * 0.25,
                y - 0.02,
                across + size * 0.25,
                y - 0.02,
                "#3a3d42",
                0.004
            );
            surface.raise(batch, materials.bezel, across, y - 0.012, size, size, 0.007);
        });
        for (const side of [-1, 1]) {
            paint.screw(x + side * (columnWidth / 2 - 0.016), y - rowHeight / 2 + 0.018);
        }
    });
    deck.indicators.lamp(surface, 0.09, front + 0.038, 0.022, 0.008, 0.001, ({ controls }) =>
        controls.switches.battery ? LAMP.off : LAMP.white
    );
}
