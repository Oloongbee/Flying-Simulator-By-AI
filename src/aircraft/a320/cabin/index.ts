/** Walkable A320 cabin: assembles the parts, swings the cockpit door and runs the lights. */
import { Group, Vector3 } from "three";
import type { Cabin, FloorPoint } from "../../../core/types";
import { box, mesh, StaticBatch } from "../../cockpit/geometry";
import type { Deck } from "../../flightdeck/deck";
import type { DeckLighting } from "../../flightdeck/lighting";
import { DOORWAY } from "../../flightdeck/shell";
import { AFT, AREAS, FLOOR, FRONT, placeName, SEAT } from "./layout";
import { addLining } from "./lining";
import { createCabinMaterials } from "./materials";
import { addMonuments } from "./monuments";
import { createSeating } from "./seating";

const DOOR_OPEN = 1.5;
/** The door opens for a walker within this distance. */
const DOOR_REACH = 1.1;
/** Belt signs go off above this height in metres (10,000 ft). */
const SIGNS_OFF = 3048;

/** The door hangs on the left edge and swings aft into the corridor. Body frame. */
function createDoor(deck: Deck): Group {
    const { panel, metal, darkMetal } = deck.materials;
    const door = new Group();
    door.position.set(-DOORWAY.half, FLOOR, FRONT);
    const { half, height } = DOORWAY;
    const leaf = mesh(box(half * 2, height, 0.03, 0.008), panel, [half, height / 2, 0]);
    // With the cabin hidden the door has to keep the sun out of the flight deck.
    leaf.castShadow = true;
    door.add(leaf);
    for (const side of [-1, 1]) {
        door.add(mesh(box(0.03, 0.1, 0.03, 0.01), metal, [half * 1.75, 0.95, side * 0.03]));
    }
    door.add(mesh(box(0.05, 0.05, 0.012, 0.004), darkMetal, [half, 1.52, 0.018]));
    return door;
}

/** Everything is in the body frame; `deckOrigin` is where the flight deck's own frame sits. */
export function createCabin(
    deck: Deck,
    lights: DeckLighting,
    deckOrigin: Vector3
): { group: Group; cabin: Cabin } {
    const materials = createCabinMaterials(deck.materials);
    const interior = new Group();
    const batch = new StaticBatch();
    addLining(batch, materials);
    addMonuments(batch, materials);
    batch.build(interior);
    interior.add(createSeating(materials));
    interior.visible = false;
    const door = createDoor(deck);
    const group = new Group();
    group.add(interior, door);

    let walker: FloorPoint | null = null;
    let swing = 0;
    deck.updaters.push(({ state, lighting, delta }) => {
        const near = walker && Math.abs(walker.z - FRONT) < DOOR_REACH;
        const target = near ? 1 : 0;
        const step = Math.min(Math.abs(target - swing), delta * 1.8);
        swing += Math.sign(target - swing) * step;
        door.rotation.y = -DOOR_OPEN * swing * swing * (3 - 2 * swing);
        if (!walker) return;
        const glow = 0.1 + 0.16 * lighting.nightFactor;
        for (const material of materials.lit) material.emissiveIntensity = glow;
        materials.people.emissiveIntensity = 0.3 * lighting.nightFactor;
        const signs = state.onGround || state.altitude < SIGNS_OFF;
        materials.belts.color.setScalar(signs ? 1 : 0.1);
    });

    const shaded = new Vector3(0, 0.9, (FRONT + AFT) / 2).sub(deckOrigin);
    let shown = false;
    const cabin: Cabin = {
        floor: FLOOR,
        areas: AREAS,
        seat: SEAT,
        placeName,
        setWalker(point, shadows) {
            walker = point;
            if (shown === !!point) return;
            shown = !!point;
            interior.visible = shown;
            if (!shown) swing = 0;
            lights.coverCabin(shown ? shaded : null, (AFT - FRONT) / 2 + 1.2, shadows);
        },
    };
    return { group, cabin };
}
