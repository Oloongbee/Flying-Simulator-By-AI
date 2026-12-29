import { describe, expect, it } from "vitest";
import {
    CLEAR_SKY,
    CLOUD_VISIBILITY,
    extinctionBelow,
    OVERCAST_DEPTH,
    VISUAL_LIMIT,
} from "../core/sky";
import type { LightingState, SkyConditions } from "../core/types";
import { Vector3 } from "three";
import { rainLevel } from "../audio/rain-sound";
import {
    ceilingIndex,
    ceilingText,
    ceilingValue,
    VISIBILITY_STEPS,
    visibilityIndex,
    visibilityText,
} from "../ui/weather-scale";
import { applyWeatherLighting, encodeFog, lightBoost } from "./weather";
import { WEATHER_GLSL } from "./weather-glsl";

const FOGGY: SkyConditions = { visibility: 1500, ceiling: 110, rain: 0.7 };

const blank = (): LightingState => ({
    sunDirection: new Vector3(),
    sunColor: 0,
    sunIntensity: 0,
    skyColor: 0,
    groundColor: 0,
    ambientIntensity: 0,
    exposure: 1,
    nightFactor: 0,
});

describe("fog encoding", () => {
    it("leaves a clear sky without any weather term", () => {
        expect(encodeFog(1, CLEAR_SKY)).toEqual({ near: 1, far: 0 });
    });

    it("carries time, ceiling and visibility", () => {
        const { near, far } = encodeFog(2, FOGGY);
        expect(near % 4).toBe(2);
        expect(Math.floor(near / 4) - 1).toBe(110);
        expect(VISUAL_LIMIT / far).toBeCloseTo(1500);
    });
});

describe("shader model", () => {
    it("takes its constants from core/sky", () => {
        const constant = (name: string) =>
            Number(new RegExp(`${name} = ([0-9.]+);`).exec(WEATHER_GLSL)?.[1]);
        expect(constant("OVERCAST_DEPTH")).toBe(OVERCAST_DEPTH);
        expect(constant("LAYER_EXTINCTION")).toBeCloseTo(VISUAL_LIMIT / CLOUD_VISIBILITY, 7);
        const top = 110 + OVERCAST_DEPTH;
        const above = extinctionBelow(FOGGY, top + 1000) - extinctionBelow(FOGGY, top);
        expect(constant("ABOVE_EXTINCTION")).toBeCloseTo(above / 1000, 7);
    });
});

describe("lighting", () => {
    it("dims the sun below the overcast only and restores a clear sky", () => {
        const clear = blank();
        applyWeatherLighting(clear, "noon", CLEAR_SKY, 2);
        const lighting = blank();
        applyWeatherLighting(lighting, "noon", FOGGY, 2);
        expect(lighting.sunIntensity).toBeLessThan(clear.sunIntensity * 0.2);
        applyWeatherLighting(lighting, "noon", FOGGY, 2000);
        expect(lighting.sunIntensity).toBeCloseTo(clear.sunIntensity);
        applyWeatherLighting(lighting, "noon", CLEAR_SKY, 2);
        expect(lighting).toEqual(clear);
    });

    it("turns lamps up only in weather", () => {
        expect(lightBoost(CLEAR_SKY)).toBe(0);
        expect(lightBoost(FOGGY)).toBe(1);
    });
});

describe("menu scales", () => {
    it("maps visibility steps both ways", () => {
        VISIBILITY_STEPS.forEach((metres, index) => expect(visibilityIndex(metres)).toBe(index));
        expect(visibilityText(VISIBILITY_STEPS.length - 1)).toBe("40 公里以上");
        expect(visibilityText(0)).toBe("0.4 公里");
    });

    it("maps the ceiling in feet to metres", () => {
        expect(ceilingValue(0)).toBeNull();
        expect(ceilingText(8)).toBe("800 英尺");
        expect(ceilingIndex(ceilingValue(8))).toBe(8);
    });

    it("is silent without rain and louder with speed", () => {
        expect(rainLevel(0, 100, true)).toBe(0);
        expect(rainLevel(0.5, 150, true)).toBeGreaterThan(rainLevel(0.5, 0, true));
        expect(rainLevel(0.5, 0, false)).toBeLessThan(rainLevel(0.5, 0, true));
    });
});
