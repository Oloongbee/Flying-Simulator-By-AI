import { describe, expect, it } from "vitest";
import { A320_CABIN } from "../a320/cabin-plan";
import { B747_CABIN } from "../b747/cabin-plan";
import { headPose, type Sitter } from "./passengers";
import { soundPlace } from "./sound-place";

const CALM = { view: 0.25, sleepy: 0 };
const LANDING = { view: 1, sleepy: 0 };
const leftWindow = (seat: number): Sitter => ({ seat, side: -1, nearWindow: 1 });

describe("heads of the passengers", () => {
    it("move smoothly and never turn further than a neck allows", () => {
        for (let seat = 100; seat < 160; seat++) {
            let last = headPose(leftWindow(seat), 0, LANDING);
            for (let time = 1 / 60; time < 40; time += 1 / 60) {
                const pose = headPose(leftWindow(seat), time, LANDING);
                expect(Math.abs(pose.yaw)).toBeLessThan(1.5);
                expect(Math.abs(pose.yaw - last.yaw)).toBeLessThan(0.1);
                last = pose;
            }
        }
    });

    it("look out of their own window more often close to the ground", () => {
        const looking = (mood: typeof CALM) => {
            let count = 0;
            for (let seat = 0; seat < 100; seat++) {
                for (let time = 0; time < 100; time += 10) {
                    if (headPose(leftWindow(seat), time, mood).yaw > 0.9) count++;
                }
            }
            return count / 1000;
        };
        expect(looking(LANDING)).toBeGreaterThan(0.5);
        expect(looking(CALM)).toBeLessThan(0.35);
        expect(looking(CALM)).toBeGreaterThan(0.1);
    });

    it("rest when people sleep", () => {
        const mood = { view: 0, sleepy: 0.9 };
        const asleep = Array.from({ length: 200 }, (_, seat) =>
            headPose(leftWindow(seat), 3, mood)
        ).filter(({ roll }) => Math.abs(roll) > 0.2);
        expect(asleep.length).toBeGreaterThan(90);
        expect(asleep.length).toBeLessThan(170);
    });
});

describe("sound in the cabin", () => {
    it("has the engines next to the wing and their roar behind it", () => {
        const at = (z: number, x = 0) => soundPlace(A320_CABIN, { x, y: 0.03, z });
        expect(at(-3).engines).toBeGreaterThan(0.9);
        expect(at(-12).engines).toBeLessThan(0.45);
        expect(at(12).behind).toBeGreaterThan(0.8);
        expect(at(-8).behind).toBe(0);
        expect(at(0, 1.4).wall).toBeGreaterThan(0.6);
        expect(at(0).wall).toBe(0);
        expect(at(0, -1.4).side).toBeLessThan(-0.8);
    });

    it("is quieter without rows of people", () => {
        const { cockpit } = B747_CABIN;
        expect(soundPlace(B747_CABIN, { x: 0, y: cockpit.floor, z: cockpit.aft }).company).toBe(0);
    });
});
