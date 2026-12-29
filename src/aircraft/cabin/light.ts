/**
 * Light in the cabin: rows of windows on both sides, light strips on top of the bins and the
 * bright ceiling. Bins, seats and floor keep part of it out. Worked out per pixel from the floor
 * plan, because so many real lamps with shadows would be far too slow.
 */
import {
    Color,
    DataTexture,
    DataUtils,
    HalfFloatType,
    LinearFilter,
    Quaternion,
    RGBAFormat,
    Vector2,
    Vector3,
    Vector4,
    type MeshStandardMaterial,
} from "three";
import type { LightingState } from "../../core/types";
import { lightInterior } from "../cockpit/interior-light";
import { SEAT_WIDTH, type CabinPlan, type DeckPlan, type DeckShape } from "./plan";

/** Samples along the cabin; each deck takes two rows of the texture. */
const SAMPLES = 512;
/** Colour of the light strips by day; warmer when the cabin is dimmed for the night. */
const DAY_LAMP = new Color(1, 0.95, 0.87);
const NIGHT_LAMP = new Color(1, 0.76, 0.5);

const GLSL = /* glsl */ `
uniform sampler2D cabinMap;
uniform vec2 cabinSpan;
uniform vec4 cabinDecks[2];
uniform vec4 cabinBins[2];
uniform vec2 cabinAisles;
uniform vec2 cabinWindows[2];
uniform vec3 cabinSky;
uniform vec3 cabinGround;
uniform vec3 cabinUp;
uniform vec2 cabinSides;
uniform vec3 cabinLamp;
uniform vec2 cabinSun;

/** Light of a long strip; surfaces facing along the cabin get a third of it. */
float stripLight(vec2 to, vec3 normal, float size) {
    float range = length(to);
    float facing = max(0.0, dot(normal.xy, to / range)) + 0.32 * abs(normal.z);
    return facing / max(range, size);
}

/**
 * Beyond the shadowed stretch the sun would shine through the walls. Eyes used to the cabin see
 * the patches of sun much brighter than somebody outside would.
 */
float interiorSun(vec3 place) {
    if (cabinSun.y <= 0.0) return 0.0;
    return 2.6 * smoothstep(cabinSun.y, cabinSun.y - 1.5, abs(place.z - cabinSun.x));
}

vec3 interiorLight(vec3 place, vec3 normal, vec3 even) {
    int deck = place.y > cabinDecks[1].x - 0.06 ? 1 : 0;
    vec4 levels = cabinDecks[deck];
    vec4 bins = cabinBins[deck];
    float along = (place.z - cabinSpan.x) / cabinSpan.y;
    float row = float(deck) * 0.5;
    // Seats, side bins, middle bins; half width at the windows, ceiling above the floor.
    vec4 plan = texture2D(cabinMap, vec2(along, row + 0.125));
    vec4 room = texture2D(cabinMap, vec2(along, row + 0.375));
    float height = place.y - levels.x;
    float across = abs(place.x);
    float shelf = bins.y;

    // Floor and foot wells: open in the aisles, narrow between the rows.
    float aisle = smoothstep(0.5, 0.12, min(abs(across - cabinAisles.x), abs(across - cabinAisles.y)));
    float open = mix(1.0, mix(0.16, 0.6, aisle), plan.r);
    float openness = mix(open, 1.0, smoothstep(0.05, 1.15, height));

    // Daylight through the windows, brighter close to each pane.
    vec3 day = vec3(0.0);
    for (int i = 0; i < 2; i++) {
        float side = i == 0 ? -1.0 : 1.0;
        vec2 to = vec2(side * room.r, levels.y) - place.xy;
        float range = length(to);
        float emitted = max(0.0, side * to.x / range);
        float pane = 1.0 + 0.75 * exp(-range * 1.7) *
            cos(6.2832 * (place.z - cabinWindows[deck].x) / cabinWindows[deck].y);
        vec3 seen = mix(cabinGround, cabinSky,
            smoothstep(-0.35, 0.35, dot(cabinUp.xy, to / range)));
        // The seats between here and the far windows.
        float past = mix(1.0, smoothstep(0.45, 1.25, height), plan.r * smoothstep(0.5, 1.6, range));
        // The edge of the bins hides the windows from the ceiling.
        float under = mix(1.0, smoothstep(shelf + 0.45, shelf - 0.05, height), 0.75 * plan.g);
        day += seen * (cabinSides[i] * stripLight(to, normal, 0.3) * emitted * pane * past * under);
    }

    // Strips on the bins: straight onto the ceiling, over the edge into the opposite seats.
    float lamps = 0.0;
    vec2 strip = vec2(bins.x + 0.17, shelf + 0.56);
    for (int i = 0; i < 2; i++) {
        float side = i == 0 ? -1.0 : 1.0;
        vec2 to = vec2(side * strip.x, strip.y + levels.x) - place.xy;
        float inward = side * to.x;
        float clear = smoothstep(0.3, 1.0, inward / max(0.02, to.y));
        clear *= mix(1.0, step(to.y, 0.02), plan.b * step(place.x * side, 0.0));
        lamps += plan.g * clear * stripLight(to, normal, 0.22) * 0.34;
    }

    // The bright ceiling over the aisles. Bins throw a soft shadow on the window seats.
    float ceiling = 0.0;
    for (int i = 0; i < 2; i++) {
        float from = i == 0 ? -cabinAisles.x : cabinAisles.x;
        vec2 to = vec2(from, levels.x + room.g + 0.12) - place.xy;
        float crossing = abs(mix(place.x, from, clamp((shelf + 0.1 - height) / max(0.05, to.y), 0.0, 1.0)));
        float below = step(height, shelf + 0.1);
        float shade = below * plan.g * smoothstep(bins.x - 0.12, bins.x + 0.4, crossing);
        float middle = below * plan.b * smoothstep(0.98, 0.55, crossing);
        float facing = 0.5 + 0.5 * dot(normal.xy, normalize(to));
        ceiling += facing * facing * (1.0 - 0.88 * shade) * (1.0 - 0.88 * middle) /
            max(0.9, length(to));
    }
    ceiling *= 0.42;

    // What is left after many reflections.
    float corner = 1.0 - 0.45 * plan.g * smoothstep(bins.x, bins.x + 0.5, across) *
        smoothstep(shelf - 0.45, shelf, height) * step(height, shelf + 0.03);
    vec3 spread = (cabinSky + cabinGround) * 0.035 + cabinLamp * 0.13;
    return (day + cabinLamp * (lamps + ceiling) + spread * corner) * openness * PI;
}
`;

/** Two rows per deck: what stands at each station, and how wide and high the cabin is there. */
function drawPlan(shapes: DeckShape[], front: number, length: number): DataTexture {
    const data = new Uint16Array(SAMPLES * 4 * 4);
    const within = (ranges: [number, number][], z: number) =>
        ranges.some(([from, to]) => z > from && z < to) ? 1 : 0;
    for (let deck = 0; deck < 2; deck++) {
        const shape = shapes[Math.min(deck, shapes.length - 1)];
        const { plan } = shape;
        const rows = plan.sections.map(({ first, rows: count, pitch }): [number, number] => [
            first - 0.3,
            first + (count - 1) * pitch + 0.4,
        ]);
        for (let i = 0; i < SAMPLES; i++) {
            const z = front + ((i + 0.5) / SAMPLES) * length;
            const station = Math.max(plan.front, Math.min(plan.aft, z));
            const values = [
                [within(rows, z), within(plan.bins.sides, z), within(plan.bins.centre, z), 0],
                [
                    shape.wall(station, plan.floor + plan.windowHeight),
                    shape.ceiling(station) - plan.floor,
                    0,
                    0,
                ],
            ];
            values.forEach((texel, line) => {
                const start = ((deck * 2 + line) * SAMPLES + i) * 4;
                texel.forEach((value, k) => (data[start + k] = DataUtils.toHalfFloat(value)));
            });
        }
    }
    const texture = new DataTexture(data, SAMPLES, 4, RGBAFormat, HalfFloatType);
    texture.minFilter = texture.magFilter = LinearFilter;
    texture.needsUpdate = true;
    return texture;
}

/** Distances of the two aisles from the centre line; one aisle counts twice. */
function aislesOf({ sections }: DeckPlan): number {
    const columns = sections[0]?.columns ?? [];
    const side = columns.find(({ x }) => x > 0.1);
    if (!side || !columns.some(({ x }) => Math.abs(x) < 0.1)) return 0;
    return side.x - (side.letters.length * SEAT_WIDTH) / 2 - 0.27;
}

export interface CabinLight {
    apply(material: MeshStandardMaterial): void;
    /** Where the sun has shadows and may shine; no reach means nowhere. */
    sunAt(station: number, reach: number): void;
    /** Returns the colour of the strips themselves. */
    update(lighting: LightingState, orientation: Quaternion): Color;
}

export function createCabinLight(plan: CabinPlan, shapes: DeckShape[]): CabinLight {
    const front = Math.min(...plan.decks.map((deck) => deck.front));
    const length = Math.max(...plan.decks.map((deck) => deck.aft)) - front;
    // The shader takes the second deck above its floor; a single deck puts that out of reach.
    const decks = [...plan.decks].sort((a, b) => a.floor - b.floor);
    const sorted = decks.map((deck) => shapes.find((shape) => shape.plan === deck)!);
    const perDeck = <T>(pick: (deck: DeckPlan, only: boolean) => T): T[] => [
        pick(decks[0], false),
        pick(decks[1] ?? decks[0], !decks[1]),
    ];
    const uniforms = {
        cabinMap: { value: drawPlan(sorted, front, length) },
        cabinSpan: { value: new Vector2(front, length) },
        cabinDecks: {
            value: perDeck(
                ({ floor, windowHeight }, absent) =>
                    new Vector4(absent ? 1000 : floor, floor + windowHeight, 0, 0)
            ),
        },
        cabinBins: { value: perDeck(({ bins }) => new Vector4(bins.inner, bins.base, 0, 0)) },
        cabinWindows: {
            value: perDeck(({ windows }) => new Vector2(windows.first, windows.pitch)),
        },
        cabinAisles: { value: new Vector2().setScalar(aislesOf(decks[0])) },
        cabinSky: { value: new Color() },
        cabinGround: { value: new Color() },
        cabinUp: { value: new Vector3() },
        cabinSides: { value: new Vector2() },
        cabinLamp: { value: new Color() },
        cabinSun: { value: new Vector2() },
    };
    const toBody = new Quaternion();
    const sun = new Vector3();
    const strips = new Color();
    return {
        apply: (material) => lightInterior(material, "cabin", uniforms, GLSL),
        sunAt: (station, reach) => uniforms.cabinSun.value.set(station, reach),
        update(lighting, orientation) {
            toBody.copy(orientation).invert();
            sun.copy(lighting.sunDirection).applyQuaternion(toBody);
            uniforms.cabinUp.value.set(0, 1, 0).applyQuaternion(toBody);
            const { ambientIntensity, sunColor, nightFactor } = lighting;
            const sunny = new Color(sunColor).multiplyScalar(lighting.sunIntensity * 0.12);
            uniforms.cabinSky.value.set(lighting.skyColor).multiplyScalar(ambientIntensity);
            uniforms.cabinSky.value.add(sunny).multiplyScalar(1 - 0.9 * nightFactor * nightFactor);
            uniforms.cabinGround.value
                .set(lighting.groundColor)
                .multiplyScalar(ambientIntensity * 0.7)
                .add(sunny.multiplyScalar(0.6))
                .multiplyScalar(1 - 0.9 * nightFactor * nightFactor);
            // The side towards the sun gets the glare of cloud, haze and wing.
            const glare = (side: number) => 0.34 * (1 + 1.1 * Math.max(0, side * sun.x));
            uniforms.cabinSides.value.set(glare(-1), glare(1));
            strips.copy(DAY_LAMP).lerp(NIGHT_LAMP, nightFactor);
            uniforms.cabinLamp.value.copy(strips).multiplyScalar(0.75 - 0.42 * nightFactor);
            return strips.multiplyScalar(1.6 - 0.6 * nightFactor);
        },
    };
}
