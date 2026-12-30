/** Walkable cabin: assembles the decks, swings the cockpit door and runs the lights. */
import { Group, Vector3 } from "three";
import type { Cabin, FloorPoint } from "../../core/types";
import { box, mesh, StaticBatch } from "../cockpit/geometry";
import type { Deck } from "../flightdeck/deck";
import type { DeckLighting } from "../flightdeck/lighting";
import { DOORWAY } from "../flightdeck/shell";
import { addBins } from "./bins";
import { addLining } from "./lining";
import { createCabinLight, type CabinLight } from "./light";
import { createCabinMaterials } from "./materials";
import { addMonuments } from "./monuments";
import type { CabinMood } from "./passengers";
import { DeckShape, placeName, seatPlaces, type CabinPlan } from "./plan";
import { createSeating, type Seating } from "./seating";
import { soundPlace } from "./sound-place";
import { addStairs } from "./stairs";

const DOOR_OPEN = 1.5;
/** The door opens for a walker within this distance. */
const DOOR_REACH = 1.1;
/** Belt signs go off above this height in metres (10,000 ft). */
const SIGNS_OFF = 3048;
/** Below this height in metres there is a lot to see outside. */
const LOW = 900;
/** Within this distance of a stairwell the other deck can be seen. */
const STAIR_VIEW = 9;
/** Half length of the stretch around the walker that gets sunlight and shadows. */
const SUN_REACH = 7;

/** The door hangs on the left edge and swings aft into the corridor. Body frame. */
function createDoor(deck: Deck, { cockpit }: CabinPlan): Group {
    const { panel, metal, darkMetal } = deck.materials;
    const door = new Group();
    door.position.set(-DOORWAY.half, cockpit.floor, cockpit.aft);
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

interface Interior {
    group: Group;
    decks: { floor: number; group: Group; seating: Seating }[];
    materials: ReturnType<typeof createCabinMaterials>;
    light: CabinLight;
}

function buildInterior(deck: Deck, plan: CabinPlan): Interior {
    const shapes = plan.decks.map((each) => new DeckShape(each, plan.fuselage, plan.stairs));
    const light = createCabinLight(plan, shapes);
    const materials = createCabinMaterials(deck.materials, plan.colours, light);
    const group = new Group();
    const stairs = new StaticBatch();
    addStairs(stairs, materials, plan);
    stairs.build(group);
    const decks = shapes.map((shape) => {
        const deckPlan = shape.plan;
        const deckGroup = new Group();
        const batch = new StaticBatch();
        addLining(batch, materials, shape);
        addBins(batch, materials, deckPlan);
        addMonuments(batch, materials, shape);
        batch.build(deckGroup);
        const seating = createSeating(materials, deckPlan);
        deckGroup.add(seating.group);
        group.add(deckGroup);
        return { floor: deckPlan.floor, group: deckGroup, seating };
    });
    return { group, decks, materials, light };
}

/** Everything is in the body frame; `deckOrigin` is where the flight deck's own frame sits. */
export function createCabin(
    deck: Deck,
    lights: DeckLighting,
    deckOrigin: Vector3,
    plan: CabinPlan
): { group: Group; cabin: Cabin } {
    const door = createDoor(deck, plan);
    const group = new Group();
    group.add(door);
    /** Built when somebody first gets up, so that loading the aircraft stays quick. */
    let interior: Interior | null = null;
    let walker: FloorPoint | null = null;
    let swing = 0;
    let clock = 0;
    const mood: CabinMood = { view: 0, sleepy: 0 };
    const doorAt: FloorPoint = { x: 0, y: plan.cockpit.floor, z: plan.cockpit.aft };

    const showDecks = ({ y, z }: FloorPoint) => {
        const open = plan.stairs.some(
            ({ enclosed, low, high }) =>
                enclosed &&
                z > Math.min(low.z, high.z) - STAIR_VIEW &&
                z < Math.max(low.z, high.z) + STAIR_VIEW
        );
        const decks = interior!.decks;
        const nearest = Math.min(...decks.map(({ floor }) => Math.abs(floor - y)));
        for (const { floor, group: deckGroup, seating } of decks) {
            deckGroup.visible = open || Math.abs(floor - y) === nearest;
            seating.refine(z);
        }
    };

    deck.updaters.push(({ state, lighting, delta }) => {
        const near = walker && Math.hypot(walker.z - doorAt.z, walker.y - doorAt.y) < DOOR_REACH;
        const target = near ? 1 : 0;
        const step = Math.min(Math.abs(target - swing), delta * 1.8);
        swing += Math.sign(target - swing) * step;
        door.rotation.y = -DOOR_OPEN * swing * swing * (3 - 2 * swing);
        if (!walker || !interior) return;
        showDecks(walker);
        followSun(walker);
        clock += delta;
        const moving = state.groundSpeed > 5 && state.heightAboveGround < LOW;
        mood.view = moving ? 1 : 0.25;
        mood.sleepy = moving ? 0.1 : 0.2 + 0.7 * lighting.nightFactor;
        for (const each of interior.decks) {
            if (each.group.visible) each.seating.animate(clock, mood);
        }
        const { materials, light } = interior;
        materials.lamp.color.copy(light.update(lighting, state.orientation));
        const signs = state.onGround || state.altitude < SIGNS_OFF;
        materials.belts.color.setScalar(signs ? 1 : 0.1);
    });

    const aft = Math.max(...plan.decks.map((deckPlan) => deckPlan.aft));
    const floors = plan.decks.map(({ floor }) => floor);
    const height = (Math.min(...floors) + Math.max(...floors)) / 2 + 0.9;
    const shaded = new Vector3();
    /** The sunlit stretch moves with the walker, in steps so that its edges stay still. */
    const followSun = ({ z }: FloorPoint) => {
        const station = Math.max(doorAt.z, Math.min(aft, Math.round(z / 2) * 2));
        interior!.light.sunAt(station, sunny ? SUN_REACH - 2 : 0);
        if (shaded.z === station - deckOrigin.z) return;
        shaded.set(0, height, station).sub(deckOrigin);
        lights.coverCabin(shaded, SUN_REACH);
    };
    const seats = plan.decks.flatMap((deckPlan) =>
        deckPlan.sections.flatMap((section) => seatPlaces(deckPlan, section))
    );
    let shown = false;
    let sunny = true;
    const cabin: Cabin = {
        areas: plan.areas,
        seat: plan.seat,
        freeSeats: seats.filter(({ taken }) => !taken),
        placeName: (point) => placeName(plan, point),
        soundAt: (point) => soundPlace(plan, point),
        setWalker(point, shadows) {
            walker = point;
            sunny = shadows;
            if (shown === !!point) return;
            shown = !!point;
            if (shown && !interior) {
                interior = buildInterior(deck, plan);
                group.add(interior.group);
            }
            if (interior) interior.group.visible = shown;
            if (!shown) swing = 0;
            shaded.z = NaN;
            if (!shown) lights.coverCabin(null, 0);
        },
    };
    return { group, cabin };
}
