/** Announcements to the passengers, each at its moment of the flight. */
import type { AircraftId } from "../core/types";
import { FEET_PER_METRE } from "./runway";
import type { Session } from "./session";

const AIRLINES: Partial<Record<AircraftId, string>> = {
    a320: "青屿航空",
    b747: "沧海航空",
    a380: "云鲸航空",
};
/** Seconds of level flight before the crew talks about the cruise. */
const SETTLED = 12;
/** Turbulence from which the passengers are warned, 0 … 1. */
const ROUGH = 0.4;

type Topic = "welcome" | "takeoff" | "cruise" | "rough" | "descent" | "landing" | "around" | "taxi";

export type AnnouncedFlight = Pick<Session, "state" | "setup" | "route" | "autoflight" | "spec">;

export class CabinAnnouncer {
    private readonly said = new Set<Topic>();
    private flown = false;
    private clock = 0;
    private level = 0;
    private highest = 0;

    reset({ state }: AnnouncedFlight): void {
        this.said.clear();
        this.flown = !state.onGround;
        this.clock = this.level = this.highest = 0;
        // A flight that begins low on the approach has its descent behind it.
        if (this.flown && state.heightAboveGround * FEET_PER_METRE < 4000) {
            this.said.add("cruise").add("descent");
        }
    }

    /** `delta` in seconds of flight; returns an announcement that is due, or an empty string. */
    update(flight: AnnouncedFlight, delta: number): string {
        const airline = AIRLINES[flight.spec.id];
        if (!airline || flight.state.crashed) return "";
        this.clock += delta;
        const topic = this.topic(flight, delta);
        if (!topic || this.said.has(topic)) return "";
        this.said.add(topic);
        return this.text(topic, airline, flight);
    }

    private topic(flight: AnnouncedFlight, delta: number): Topic | null {
        const { state, setup, route, autoflight } = flight;
        // Hills below on the way are no sign of the landing.
        const height = (state.altitude - setup.target.airport.elevation) * FEET_PER_METRE;
        if (state.onGround) {
            if (this.flown) return state.groundSpeed < 40 ? "taxi" : null;
            const lined = state.engines.every((engine) => engine.running);
            if (!lined) return this.clock > 5 ? "welcome" : null;
            return this.clock > 4 ? "takeoff" : null;
        }
        this.flown = true;
        this.highest = Math.max(this.highest, height);
        if (autoflight.goingAround) {
            this.said.delete("landing");
            return "around";
        }
        this.level = Math.abs(state.verticalSpeed) < 400 ? this.level + delta : 0;
        const descending = state.verticalSpeed < -400;
        if (descending && height < 1800) return "landing";
        const approaching = route.stage === "descent" || route.stage === "approach";
        const lower = height < this.highest - 500 && this.said.has("cruise");
        if (descending && (approaching || lower)) return "descent";
        if (height < 1500) return null;
        if (setup.weather.turbulence >= ROUGH && !this.said.has("rough")) return "rough";
        return this.level > SETTLED ? "cruise" : null;
    }

    private text(topic: Topic, airline: string, { route, spec, setup }: AnnouncedFlight): string {
        const place = route.name || setup.target.airport.name;
        switch (topic) {
            case "welcome":
                return (
                    `女士们、先生们，欢迎乘坐${airline}的${spec.name}客机，前往${place}。` +
                    "请系好安全带，收起小桌板，调直座椅靠背。"
                );
            case "takeoff":
                return "女士们、先生们，飞机马上起飞，请再次确认安全带已经系好。";
            case "cruise":
                return "女士们、先生们，飞机已经平飞。坐着的时候，请一直系好安全带。";
            case "rough":
                return "女士们、先生们，飞机遇到颠簸，请回到座位，系好安全带。";
            case "descent":
                return `女士们、先生们，飞机开始下降，将要到达${place}。请收起小桌板，打开遮光板。`;
            case "landing":
                return "乘务员请就座，飞机马上着陆。";
            case "around":
                return "女士们、先生们，飞机正在复飞，这是正常的操作，请坐好，系好安全带。";
            case "taxi":
                return `女士们、先生们，飞机已经降落在${place}。飞机还在滑行，请先不要站起来。感谢您乘坐${airline}。`;
        }
    }
}
