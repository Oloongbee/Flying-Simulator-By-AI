import { describe, expect, it } from "vitest";
import { applyDeadZone, applyExpo, keyboardAuthority, stepKeyAxis } from "./shaping";

describe("input shaping", () => {
    it("removes the dead zone without a jump", () => {
        expect(applyDeadZone(0.05, 0.08)).toBe(0);
        expect(applyDeadZone(0.081, 0.08)).toBeLessThan(0.01);
        expect(applyDeadZone(-1, 0.08)).toBe(-1);
    });

    it("softens the centre and keeps full travel", () => {
        expect(applyExpo(0.5, 0.35)).toBeLessThan(0.5);
        expect(applyExpo(1, 0.35)).toBe(1);
    });

    it("reduces keyboard authority with airspeed", () => {
        expect(keyboardAuthority(40)).toBe(1);
        expect(keyboardAuthority(130)).toBeCloseTo(0.45);
    });

    it("moves smoothly and returns to centre", () => {
        const pushed = stepKeyAxis(0, 1, 0.6, 0.1);
        expect(pushed).toBeCloseTo(0.14);
        expect(stepKeyAxis(pushed, 0, 0.6, 1)).toBe(0);
        expect(stepKeyAxis(0.58, 1, 0.6, 1)).toBe(0.6);
    });
});
