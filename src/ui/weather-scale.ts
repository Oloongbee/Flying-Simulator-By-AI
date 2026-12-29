/** Slider positions of the sky rows in the menu. */
import { CLEAR_SKY } from "../core/sky";

const FOOT = 0.3048;

/** Metres of visibility, finer where it is poor. */
export const VISIBILITY_STEPS = [
    400,
    500,
    600,
    800,
    1000,
    1200,
    1500,
    2000,
    2500,
    3000,
    4000,
    5000,
    6000,
    8000,
    10000,
    15000,
    20000,
    30000,
    CLEAR_SKY.visibility,
];

export function visibilityIndex(visibility: number): number {
    const distance = (step: number) => Math.abs(Math.log(step / visibility));
    let best = 0;
    VISIBILITY_STEPS.forEach((step, index) => {
        if (distance(step) < distance(VISIBILITY_STEPS[best])) best = index;
    });
    return best;
}

export function visibilityText(index: number): string {
    const metres = VISIBILITY_STEPS[index];
    return metres >= CLEAR_SKY.visibility ? "40 公里以上" : `${metres / 1000} 公里`;
}

/** Position 0 is no overcast; each further one is 100 feet, up to 3000. */
export const CEILING_POSITIONS = 30;

export function ceilingIndex(ceiling: number | null): number {
    if (ceiling === null) return 0;
    return Math.min(CEILING_POSITIONS, Math.max(1, Math.round(ceiling / FOOT / 100)));
}

/** Metres above sea level. */
export function ceilingValue(index: number): number | null {
    return index <= 0 ? null : index * 100 * FOOT;
}

export function ceilingText(index: number): string {
    return index <= 0 ? "无低云" : `${index * 100} 英尺`;
}
