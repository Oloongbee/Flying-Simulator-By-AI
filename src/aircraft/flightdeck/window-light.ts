/** Window light of the airliner flight decks. */
import { lightThroughWindows, panesBetween } from "../cockpit/window-light";
import type { Deck } from "./deck";
import { FACE_STATION, LIP_HEIGHT } from "./glareshield";
import type { ShellSpec } from "./shell";

/** Call when the deck is finished and stands in its place. */
export function lightDeck(deck: Deck, { sill, top, windows, floor }: ShellSpec): void {
    lightThroughWindows(deck.group, {
        panes: panesBetween(sill, top, windows),
        origin: deck.group.position,
        lip: { y: LIP_HEIGHT, z: FACE_STATION },
        floor,
        gain: 2.2,
        fill: 0.5,
    });
}
