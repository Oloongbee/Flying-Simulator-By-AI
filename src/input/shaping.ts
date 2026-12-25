/** Pure input shaping functions. */

export const clamp = (value: number, low: number, high: number) =>
    Math.max(low, Math.min(high, value));

export function moveToward(current: number, target: number, maxStep: number): number {
    return current + clamp(target - current, -maxStep, maxStep);
}

export function applyDeadZone(value: number, deadZone: number): number {
    const magnitude = Math.abs(value);
    if (magnitude <= deadZone) return 0;
    return Math.sign(value) * Math.min(1, (magnitude - deadZone) / (1 - deadZone));
}

/** Blend of linear and cubic response: softer around the centre, full travel preserved. */
export function applyExpo(value: number, expo: number): number {
    return value * (1 - expo) + value * value * value * expo;
}

/** Fraction of control travel the keyboard can reach: stick forces grow with airspeed. */
export function keyboardAuthority(indicatedAirspeed: number): number {
    return 1 - 0.55 * clamp((indicatedAirspeed - 55) / 75, 0, 1);
}

/**
 * One smoothing step for a keyboard-driven axis. `direction` is -1, 0 or +1.
 * Released keys return the axis to centre faster than it was deflected.
 */
export function stepKeyAxis(
    current: number,
    direction: number,
    authority: number,
    delta: number,
    rate = 1.4,
    returnRate = 2.6
): number {
    if (direction === 0) return moveToward(current, 0, returnRate * delta);
    const reversing = current * direction < 0;
    return moveToward(current, direction * authority, (reversing ? returnRate : rate) * delta);
}
