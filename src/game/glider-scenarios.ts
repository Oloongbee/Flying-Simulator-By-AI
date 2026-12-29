/** Scenario list and start states of the glider. */
import { Vector3 } from "three";
import type { TimeOfDay, WeatherSettings } from "../core/types";
import { createThermals, tilt } from "../physics/thermals";
import { patternSide, pointOnRunway, type RunwayTarget } from "./runway";
import type { ScenarioDefinition, ScenarioId } from "./scenario-catalog";
import type { StartState } from "./scenarios";

const define = (
    id: ScenarioId,
    title: string,
    summary: string,
    plan: ScenarioDefinition["plan"]
): ScenarioDefinition => ({ id, title, summary, plan });

export const GLIDER_SCENARIOS: ScenarioDefinition[] = [
    define("winch", "绞盘起飞", "绞盘拉上天，脱钩后飞一个航线落回来。", "pattern"),
    define("approach", "进近降落", "三边 900 英尺开始，用减速板控制下滑。", "pattern"),
    define("thermal", "热气流盘旋", "1500 英尺贴着一股热气流开始，爬到 3500 英尺。", "free"),
    define("freeFlight", "自由滑翔", "3000 英尺空中起步，看着积云找上升气流。", "free"),
    define("crosswind", "侧风降落", "带阵风的正侧风五边。", "approach"),
];

export const GLIDER_EMERGENCIES: ScenarioDefinition[] = [
    define("cableBreak", "起飞时断绳", "绞盘绳在某个高度断开，马上决定落在哪里。", "pattern"),
];

const inAir = (position: Vector3, heading: number, airspeedKnots: number): StartState => ({
    kind: "air",
    position,
    heading,
    airspeedKnots,
    flaps: 0,
    throttle: 0,
    gearDown: true,
    pathDegrees: -2,
});

const FEET = 0.3048;

export function gliderStart(
    id: ScenarioId,
    home: RunwayTarget,
    weather: WeatherSettings,
    timeOfDay: TimeOfDay
): StartState {
    const { airport, end } = home;
    if (id === "approach") {
        const cross = patternSide(home) * 450;
        const position = pointOnRunway(end, 500, cross, 900 * FEET);
        return inAir(position, (end.heading + 180) % 360, 55);
    }
    if (id === "crosswind") {
        return inAir(pointOnRunway(end, -1600, 0, 850 * FEET), end.heading, 55);
    }
    if (id === "freeFlight") {
        const { x, y, z } = airport.center;
        return inAir(new Vector3(x - 1500, y + 3000 * FEET, z - 900), 90, 55);
    }
    // Beside the strongest column near the field, with its core on the left.
    const near = createThermals().slice(0, 5);
    const best = near.reduce((a, b) => (b.strength > a.strength ? b : a));
    const height = 1500 * FEET;
    const position = tilt(weather, height, new Vector3());
    // Behind the core, so that rolling into the turn ends up around it.
    position.x += best.east - 100;
    position.z += best.south + (timeOfDay === "night" ? 0 : 85);
    position.y = airport.elevation + height;
    return inAir(position, 90, 48);
}
