/** Which scenarios each aircraft offers, with their Chinese texts. */
import { AIRCRAFT_SPECS } from "../core/aircraft-specs";
import type { AircraftId, AircraftSpec } from "../core/types";
import { isJet, isLight } from "./aircraft-profile";
import type { CoachPlan } from "./coach";
import { GLIDER_EMERGENCIES, GLIDER_SCENARIOS } from "./glider-scenarios";

export type ScenarioId =
    | "takeoff"
    | "pattern"
    | "approach"
    | "coldStart"
    | "freeFlight"
    | "transfer"
    | "crosswind"
    | "nightLanding"
    | "autoland"
    | "engineFailure"
    | "lowVisibility"
    | "winch"
    | "thermal"
    | "cableBreak"
    | "aerobatics";

export interface ScenarioDefinition {
    id: ScenarioId;
    title: string;
    summary: string;
    plan: CoachPlan;
}

const define = (
    id: ScenarioId,
    title: string,
    summary: string,
    plan: CoachPlan
): ScenarioDefinition => ({ id, title, summary, plan });

export const SCENARIOS: ScenarioDefinition[] = [
    define("takeoff", "起飞", "发动机已启动，对准跑道，准备离地。", "takeoff"),
    define("pattern", "五边飞行", "起飞后绕机场一圈再落回来。", "pattern"),
    define("approach", "进近降落", "五边 3 海里，高度 1000 英尺。", "approach"),
    define("coldStart", "冷舱启动", "停机坪上从通电开始，滑行、起飞。", "coldStart"),
    define("freeFlight", "自由飞行", "3000 英尺空中起步，随便飞。", "free"),
    define("transfer", "转场", "从青屿飞到北部山谷里的云岭机场。", "transfer"),
    define("crosswind", "侧风降落", "带阵风的正侧风进近。", "approach"),
    define("nightLanding", "夜航降落", "跑道灯指引下的夜间进近。", "approach"),
];

/** Height in feet of the start of the normal approach. */
export function approachHeightFeet(spec: AircraftSpec): number {
    if (isLight(spec)) return 1000;
    const metres = Math.tan((3 * Math.PI) / 180) * (spec.pattern.finalLength * 1852 + 300);
    return Math.round((metres * 3.28084) / 100) * 100;
}

function transportScenarios(spec: AircraftSpec): ScenarioDefinition[] {
    const jet = isJet(spec);
    const approach = `五边 ${spec.pattern.finalLength} 海里，高度 ${approachHeightFeet(spec)} 英尺。`;
    const list = SCENARIOS.map((scenario) => {
        if (scenario.id === "approach") return { ...scenario, summary: approach };
        if (scenario.id === "pattern" && jet) {
            return {
                ...scenario,
                summary: `在沧海机场绕一个 ${spec.heights.pattern} 英尺的大五边。`,
            };
        }
        if (scenario.id === "nightLanding" && !jet) {
            return { ...scenario, summary: "沧海机场的长跑道，灯光指引。" };
        }
        if (scenario.id === "transfer" && jet) {
            const summary = "起飞后用自动驾驶飞一个大航线再回来落地。";
            return define("transfer", "长五边（自动驾驶）", summary, "autopilotPattern");
        }
        return scenario;
    });
    if (!jet) return list;
    const autoland = define(
        "autoland",
        "自动进近与自动着陆",
        "12 海里外开始，接通自动驾驶并预位进近。",
        "autoland"
    );
    list.splice(3, 0, autoland);
    if (spec.flyByWire === "fighter") {
        const summary = "10000 英尺、450 节：筋斗、横滚、殷麦曼。";
        list.push(define("aerobatics", "特技飞行", summary, "free"));
    }
    return list;
}

const catalog = new Map<AircraftId, ScenarioDefinition[]>();

export function scenariosFor(aircraft: AircraftId): ScenarioDefinition[] {
    const spec = AIRCRAFT_SPECS[aircraft];
    if (spec.engineKind === "none") return GLIDER_SCENARIOS;
    if (isLight(spec)) return SCENARIOS;
    let list = catalog.get(aircraft);
    if (!list) catalog.set(aircraft, (list = transportScenarios(spec)));
    return list;
}

/** Failure and bad weather training, offered for every aircraft. */
export const EMERGENCIES: ScenarioDefinition[] = [
    define("engineFailure", "起飞时发动机停车", "中断还是继续，停车那一刻决定。", "pattern"),
    define("lowVisibility", "雨雾低能见度进近", "200 英尺看不见跑道就复飞。", "approach"),
];

/** Everything on the main menu: the routine flights and then the emergencies. */
export function menuScenarios(aircraft: AircraftId): ScenarioDefinition[] {
    const glider = AIRCRAFT_SPECS[aircraft].engineKind === "none";
    return [...scenariosFor(aircraft), ...(glider ? GLIDER_EMERGENCIES : EMERGENCIES)];
}

export function findScenario(id: string, aircraft: AircraftId = "c172"): ScenarioDefinition {
    const list = menuScenarios(aircraft);
    return list.find((scenario) => scenario.id === id) ?? list[0];
}
