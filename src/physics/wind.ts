/** Mean wind with logarithmic profile and veer, smooth gusts and Dryden-like turbulence. */
import type { Vector3 } from "three";
import type { WeatherSettings, WindField } from "../core/types";
import { DEGREES, KNOT } from "./c172-data";

const ROUGHNESS = 0.1;

/** Sum of incommensurate sines with a falling spectrum; roughly unit variance. */
function colouredNoise(phase: number, seed: number): number {
    return (
        0.8 * Math.sin(phase + seed * 1.7) +
        0.65 * Math.sin(phase * 2.13 + seed * 4.1) +
        0.48 * Math.sin(phase * 4.71 + seed * 2.3) +
        0.36 * Math.sin(phase * 9.87 + seed * 5.9) +
        0.24 * Math.sin(phase * 21.3 + seed * 3.3)
    );
}

export function createWindField(settings: WeatherSettings): WindField {
    return {
        settings,
        sample(position: Vector3, heightAboveGround: number, time: number, target: Vector3) {
            const height = Math.max(0, heightAboveGround);
            const profile = Math.min(
                1.5,
                Math.log((height + ROUGHNESS) / ROUGHNESS) / Math.log((10 + ROUGHNESS) / ROUGHNESS)
            );
            const gustRange = Math.max(0, settings.gustSpeed - settings.windSpeed);
            const gust = gustRange * Math.max(0, colouredNoise(time * 0.23, 3) * 0.6);
            const speed = (settings.windSpeed * profile + gust * Math.min(1, profile)) * KNOT;
            const veer = 20 * Math.min(1, height / 500);
            const direction = (settings.windDirection + veer) * DEGREES;
            target.set(-Math.sin(direction) * speed, 0, Math.cos(direction) * speed);

            if (settings.turbulence > 0) {
                const sigma = settings.turbulence * 1.6 * (1 + Math.exp(-height / 200));
                const nearGround = Math.min(1, 0.2 + height / 30);
                const { x, y, z } = position;
                target.x += sigma * 0.7 * colouredNoise((x + z * 0.6) / 90 + time * 0.31, 1);
                target.z += sigma * 0.7 * colouredNoise((z - x * 0.4) / 90 + time * 0.37, 2);
                target.y +=
                    sigma *
                    0.5 *
                    nearGround *
                    colouredNoise((x * 0.8 + z + y) / 40 + time * 0.53, 4);
            }
            return target;
        },
    };
}
