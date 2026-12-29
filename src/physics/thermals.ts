/** Thermals under fair weather cumulus and slope lift, added to a wind field. */
import { Vector3 } from "three";
import type { TerrainSampler, WeatherSettings, WindField } from "../core/types";
import { CLOUD_BASE } from "../world/clouds-field";
import { HOME_AIRPORT } from "../world/layout";
import { seededRandom } from "../game/random";
import { terrainHeight } from "../world/terrain-height";
import { DEGREES, KNOT } from "./c172-data";

export interface Thermal {
    /** Foot of the column on the ground. */
    east: number;
    south: number;
    /** Metres. */
    radius: number;
    /** Core lift in m/s. */
    strength: number;
}

/** Lift speed in m/s that sets how far the wind bends a column over. */
const RISE = 2.5;
/** About what a circling glider sinks through the air, m/s. */
const CIRCLING_SINK = 0.9;
const COUNT = 14;

export function createThermals(seed = 21): Thermal[] {
    const random = seededRandom(seed);
    const { center } = HOME_AIRPORT;
    const found: Thermal[] = [];
    for (let attempt = 0; attempt < 2000 && found.length < COUNT; attempt++) {
        const bearing = random() * Math.PI * 2;
        // The first few stand close to the field.
        const range = found.length < 5 ? 600 + random() * 1400 : 1500 + random() * 4500;
        const east = center.x + Math.sin(bearing) * range;
        const south = center.z - Math.cos(bearing) * range;
        const radius = 160 + random() * 140;
        const strength = 2 + random() * 2;
        const crowded = found.some(
            (other) => Math.hypot(other.east - east, other.south - south) < 850
        );
        if (!crowded && terrainHeight(east, south) > 6) {
            found.push({ east, south, radius, strength });
        }
    }
    return found;
}

/** Downwind shift of a column at `height` metres above its foot. */
export function tilt(weather: WeatherSettings, height: number, target: Vector3): Vector3 {
    // Wind aloft is stronger than at 10 m and has veered.
    const reach = (Math.max(0, height) / RISE) * weather.windSpeed * KNOT * 1.4;
    const direction = (weather.windDirection + 18) * DEGREES;
    return target.set(-Math.sin(direction) * reach, 0, Math.cos(direction) * reach);
}

const smooth = (low: number, high: number, value: number) => {
    const t = Math.max(0, Math.min(1, (value - low) / (high - low)));
    return t * t * (3 - 2 * t);
};

const shift = new Vector3();
const lean = new Vector3();
/** 0 … 1 how far inside a column the last point asked about was. */
let inside = 0;

/** Vertical air speed of all thermals at a point; `height` is above ground. */
export function thermalLift(
    thermals: Thermal[],
    weather: WeatherSettings,
    position: Vector3,
    height: number
): number {
    inside = 0;
    if (position.y >= CLOUD_BASE) return 0;
    const growth = smooth(10, 250, height) * (1 - smooth(CLOUD_BASE - 120, CLOUD_BASE, position.y));
    if (growth === 0) return 0;
    tilt(weather, height, shift);
    let lift = 0;
    for (const { east, south, radius, strength } of thermals) {
        const x = position.x - east - shift.x;
        const z = position.z - south - shift.z;
        const square = (x * x + z * z) / (radius * radius);
        if (square > 9) continue;
        // Rising core with a ring of weaker sink around it.
        lift += strength * (1 - square) * Math.exp(-square);
        inside = Math.max(inside, growth * Math.exp(-square / 2.5));
    }
    return lift * growth;
}

/** Wind rising up the windward side of a hill. */
export function slopeLift(
    terrain: TerrainSampler,
    wind: Vector3,
    position: Vector3,
    height: number
): number {
    if (height > 500) return 0;
    const { x, z } = position;
    const east = (terrain.heightAt(x + 60, z) - terrain.heightAt(x - 60, z)) / 120;
    const south = (terrain.heightAt(x, z + 60) - terrain.heightAt(x, z - 60)) / 120;
    const lift = (wind.x * east + wind.z * south) * Math.exp(-Math.max(0, height) / 150);
    return Math.max(-2, Math.min(3, lift));
}

export function withLift(base: WindField, terrain: TerrainSampler, thermals: Thermal[]): WindField {
    return {
        settings: base.settings,
        sample(position, height, time, target) {
            base.sample(position, height, time, target);
            target.y += slopeLift(terrain, target, position, height);
            const lift = thermalLift(thermals, base.settings, position, height);
            // The air in a column rises along its leaning axis, so circling in it keeps station.
            tilt(base.settings, 1, lean).multiplyScalar(Math.max(0, lift - CIRCLING_SINK));
            target.x += (lean.x - target.x) * inside;
            target.z += (lean.z - target.z) * inside;
            target.y += lift;
            return target;
        },
    };
}
