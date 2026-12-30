/** What the coach line and the HUD say about the chosen destination. */
import type { CoachOutput } from "../game/coach";
import type { Session } from "../game/session";
import { FOOT } from "./performance";
import type { RouteFlight } from "./route-flight";

const threeDigits = (heading: number) =>
    String(((Math.round(heading) % 360) + 360) % 360 || 360).padStart(3, "0");

export const minutesText = (seconds: number): string =>
    `约 ${Math.max(1, Math.round(seconds / 60))} 分钟`;

export const runwayText = (route: RouteFlight): string => {
    const target = route.route?.target;
    return target ? `${target.airport.name} ${target.end.designator} 跑道` : route.name;
};

function followingMessage(route: RouteFlight): string {
    const left = `剩 ${route.milesLeft.toFixed(1)} 海里，${minutesText(route.secondsLeft)}`;
    if (!route.route && route.stage === "climb") {
        return `四周的山比飞机高：先直着爬高，再转向${route.name}`;
    }
    const cruise = Math.round((route.route?.cruise ?? 0) / FOOT / 100) * 100;
    switch (route.stage) {
        case "climb":
            return `自动飞往${runwayText(route)}：爬升到 ${cruise} 英尺，${left}`;
        case "cruise":
            return `自动飞往${runwayText(route)}：${left}。N 看地图，Z 随时接管`;
        case "descent":
            return `正在下降去${runwayText(route)}：${left}`;
        case "approach":
            return `自动降落在${runwayText(route)}：襟翼、起落架和速度都由飞机处理，手放在杆上但不要动`;
        case "circling":
            return "已到选定的地点，正在绕圈。按 N 在地图上选下一个目的地，或按 Z 接管";
        case "rollout":
            return "已接地，飞机自动刹车，一直到停稳";
        default:
            return "";
    }
}

/** Advice for a pilot who flies the route by hand. */
function handFlown(session: Session): string {
    const { route, state } = session;
    const { tracker } = route;
    if (!tracker) return route.problem;
    if (session.spec.autoflight) return `按 Z，飞机会自动飞往${runwayText(route)}并降落`;
    const altitude = Math.round(tracker.altitude(0) / FOOT / 100) * 100;
    const heading = threeDigits(tracker.heading(state));
    const left = `剩 ${route.milesLeft.toFixed(1)} 海里`;
    return `飞往${runwayText(route)}：航向 ${heading}，高度 ${altitude} 英尺，${left}`;
}

/** Replaces the usual advice while a destination is set. Warnings always stay. */
export function routeCoaching(session: Session, usual: CoachOutput): CoachOutput {
    const { route, state } = session;
    if (!route.destination || state.crashed) return usual;
    const message = route.following || route.stage === "rollout" ? followingMessage(route) : "";
    if (message) return { ...usual, message };
    const busy =
        state.onGround || ["takeoffRoll", "final", "flare", "rollout"].includes(usual.phase);
    if (busy || state.heightAboveGround < 60) return usual;
    return { ...usual, message: handFlown(session) };
}
