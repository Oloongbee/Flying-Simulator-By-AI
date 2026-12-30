/** Player preferences, persisted in localStorage. */
import { AIRCRAFT_ORDER } from "../core/aircraft-specs";
import { CLEAR_SKY } from "../core/sky";
import type { AircraftId, SkyConditions, TimeOfDay, WeatherSettings } from "../core/types";
import type { Difficulty } from "./scenarios";

export type Quality = "low" | "medium" | "high";

export interface Settings {
    aircraft: AircraftId;
    /** Spoken height callouts, using a voice installed on this computer. */
    voiceCallouts: boolean;
    difficulty: Difficulty;
    timeOfDay: TimeOfDay;
    weather: WeatherSettings;
    /** `ceiling` is metres above sea level. */
    sky: SkyConditions;
    volume: number;
    mouseSensitivity: number;
    invertPitch: boolean;
    quality: Quality;
    guidanceFrames: boolean;
    /** What to do next, and which keys to press. */
    hints: boolean;
    /** Other aircraft at the airports, and the tower. */
    traffic: boolean;
}

const STORAGE_KEY = "skyhawk-settings";

export function defaultSettings(): Settings {
    return {
        aircraft: "c172",
        voiceCallouts: true,
        difficulty: "standard",
        timeOfDay: "noon",
        weather: { windDirection: 100, windSpeed: 5, gustSpeed: 7, turbulence: 0.15 },
        sky: { ...CLEAR_SKY },
        volume: 0.8,
        mouseSensitivity: 1,
        invertPitch: false,
        quality: "high",
        guidanceFrames: true,
        hints: true,
        traffic: true,
    };
}

export function loadSettings(): Settings {
    const settings = defaultSettings();
    try {
        const stored = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? "{}");
        const weather = { ...settings.weather, ...stored.weather };
        const sky = { ...settings.sky, ...stored.sky };
        const merged: Settings = { ...settings, ...stored, weather, sky };
        if (!AIRCRAFT_ORDER.includes(merged.aircraft)) merged.aircraft = "c172";
        return merged;
    } catch {
        return settings;
    }
}

export function saveSettings(settings: Settings): void {
    try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(settings));
    } catch {
        // Storage can be unavailable for file:// pages; the game works without it.
    }
}
