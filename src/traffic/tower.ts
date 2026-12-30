/** The controller's side of the conversation with the player, as subtitles. */
import { AIRCRAFT_SPECS } from "../core/aircraft-specs";
import type { AircraftSpec, AircraftState, WeatherSettings } from "../core/types";
import { radioDigits, type Message } from "../game/messages";
import { FEET_PER_METRE, headingDifference, METRES_PER_NAUTICAL_MILE } from "../game/runway";
import { isLight } from "../game/aircraft-profile";
import { PLAYER_CALLSIGNS } from "./callsigns";
import type { FieldTraffic, TrafficReport } from "./field-traffic";
import type { Mover } from "./mover";

/** Seconds before the tower first speaks, so that the picture is there first. */
const SETTLE = 2;
/** Metres on the final approach at which the tower takes over, and clears the landing. */
const CONTACT = 16000;
const CLEAR_LANDING = { light: 3000, heavy: 6500 };
/** With somebody on the runway the player is sent around at this distance. */
const LAST_CHANCE = { light: 500, heavy: 1100 };
const ADVISE = { range: 5000, height: 450, again: 100 };
const DIRECTIONS = ["正前方", "右前方", "右侧", "右后方", "正后方", "左后方", "左侧", "左前方"];

type Phase = "ground" | "cleared" | "airborne" | "landing" | "rollout";

export class Tower {
    private phase: Phase;
    private clock = 0;
    private readonly said = new Set<string>();
    private readonly advised = new Map<Mover, number>();
    private readonly callsign: string;

    constructor(
        private readonly field: FieldTraffic,
        private readonly spec: AircraftSpec,
        private readonly weather: WeatherSettings,
        private readonly send: (message: Message) => void
    ) {
        this.phase = field.player.onGround ? "ground" : "airborne";
        this.callsign = PLAYER_CALLSIGNS[spec.id];
        field.onReport = (report) => this.relay(report);
    }

    private get runway(): string {
        return `跑道 ${this.field.end.designator}`;
    }

    private get wind(): string {
        const { windDirection, windSpeed } = this.weather;
        const speed = Math.round(windSpeed);
        return speed < 1 ? "静风" : `地面风 ${Math.round(windDirection) || 360} 度 ${speed} 节`;
    }

    private transmit(text: string): void {
        const { name } = this.field.plan.airport;
        const speaker = `${name.replace(/(国际)?机场$/, "")}塔台`;
        this.send({ kind: "tower", speaker, text, speech: radioDigits(text) });
    }

    /** To the player; the crew repeats what matters. */
    private tell(text: string, answer = ""): void {
        this.transmit(`${this.callsign}，${text}`);
        if (answer)
            this.send({ kind: "crew", speaker: "机组", text: `${answer}，${this.callsign}` });
    }

    private once(key: string): boolean {
        if (this.said.has(key)) return false;
        this.said.add(key);
        return true;
    }

    /** The others hear their clearances on the same frequency. */
    private relay({ kind, mover }: TrafficReport): void {
        if (this.field.player.range > CONTACT) return;
        const text = {
            takeoff: `${this.wind}，${this.runway}，可以起飞。`,
            land: `${this.runway}，可以落地。`,
            goAround: "复飞，沿跑道方向爬升。",
        }[kind];
        this.transmit(`${mover.callsign}，${text}`);
    }

    update(state: AircraftState, delta: number): void {
        this.clock += delta;
        if (this.clock < SETTLE) return;
        if (this.phase === "ground") this.onGround(state);
        else if (this.phase === "cleared") this.departing(state);
        else if (this.phase === "airborne") this.arriving(state);
        else if (this.phase === "landing") this.landing(state);
        else this.rollout(state);
        if (!state.onGround) this.advise(state);
    }

    private onGround(state: AircraftState): void {
        const { field } = this;
        const { player } = field;
        if (!player.onGround) {
            this.phase = "airborne";
            return;
        }
        if (!state.engines.some((engine) => engine.running)) return;
        if (!player.waiting && !player.onRunway) {
            if (player.range > field.plan.airport.runwayLength) return;
            if (!this.once("taxi")) return;
            this.tell(`滑到${this.runway} 的跑道头，停在跑道外等待。`, `滑到${this.runway} 外等待`);
            return;
        }
        if (!field.openForPlayer) {
            if (!this.once("wait")) return;
            const landing = field.nextLanding < Infinity;
            const reason = landing ? "有飞机正在落地" : "前面的飞机正在起飞";
            this.tell(player.onRunway ? `原地等待，${reason}。` : `在跑道外等待，${reason}。`);
            return;
        }
        field.reserved = true;
        this.phase = "cleared";
        this.clock = SETTLE;
        const enter = player.onRunway ? "" : "可以进跑道，";
        this.tell(`${this.wind}，${this.runway}，${enter}可以起飞。`, `${this.runway}，可以起飞`);
    }

    private departing(state: AircraftState): void {
        const { field } = this;
        const { player } = field;
        if (!state.onGround) {
            if (player.height < 150) return;
            field.reserved = false;
            this.phase = "airborne";
            this.said.clear();
            this.tell("已看到你离地，按计划爬升，一路平安。");
            return;
        }
        // Taxied away again without taking off.
        if (!player.onRunway && !player.waiting && this.clock > 60) this.reset("ground");
    }

    private reset(phase: Phase): void {
        this.phase = phase;
        this.field.reserved = false;
        this.said.clear();
    }

    private get size(): "light" | "heavy" {
        return isLight(this.spec) ? "light" : "heavy";
    }

    private arriving(state: AircraftState): void {
        const { field } = this;
        const { player } = field;
        if (state.onGround) {
            // Landed without a clearance, or somewhere else.
            if (player.onRunway) this.phase = "rollout";
            else if (player.speed < 15) this.reset("ground");
            return;
        }
        const { final } = player;
        if (final === null || final > CONTACT || player.climbing) return;
        const before = field.ahead(final);
        const clear = CLEAR_LANDING[this.size];
        if (final > clear) {
            if (final < clear * 1.3 || !this.once("contact")) return;
            const type = before && AIRCRAFT_SPECS[before.type].name;
            const order = type ? `前面还有一架${type}，你第二个落地` : "你第一个落地";
            this.tell(`看到你了，继续进近，${this.runway}，${order}。`);
            return;
        }
        if (field.free() && !before) {
            field.reserved = true;
            this.phase = "landing";
            this.tell(`${this.wind}，${this.runway}，可以落地。`, `${this.runway}，可以落地`);
        } else if (final < LAST_CHANCE[this.size]) {
            if (this.once("around")) this.tell("复飞，跑道上有飞机，马上复飞。", "复飞");
        } else if (this.once("continue")) {
            this.tell("继续进近，跑道上还有飞机，等我的落地许可。");
        }
    }

    private landing(state: AircraftState): void {
        const { player } = this.field;
        if (state.onGround) {
            this.phase = "rollout";
            return;
        }
        // Went around or flew away.
        const past = player.final === null && !player.onRunway;
        if (!past || state.verticalSpeed < 300 || player.height < 40) return;
        this.reset("airborne");
        const altitude = Math.round(this.spec.heights.pattern / 100) * 100;
        this.tell(`收到你复飞，爬到 ${altitude} 英尺，绕回来重新进近。`);
    }

    private rollout(state: AircraftState): void {
        const { player } = this.field;
        if (!state.onGround) {
            if (player.height > 100) this.reset("airborne");
            return;
        }
        if (player.onRunway) {
            if (player.speed < 28 && this.once("vacate")) this.tell("减速后从前面的道口离开跑道。");
            return;
        }
        this.reset("ground");
        // The way to the stand is the only thing left; a new departure starts from there.
        this.said.add("taxi");
        this.tell("已离开跑道，可以滑到停机位。");
    }

    /** Points out aircraft in the air close by. */
    private advise(state: AircraftState): void {
        if (state.heightAboveGround < 150 || this.phase === "landing") return;
        for (const mover of this.field.movers) {
            const other = mover.state;
            if (mover.height < 60) continue;
            const above = other.position.y - state.position.y;
            const east = other.position.x - state.position.x;
            const south = other.position.z - state.position.z;
            const range = Math.hypot(east, south);
            if (range > ADVISE.range || Math.abs(above) > ADVISE.height) continue;
            const before = this.advised.get(mover);
            if (before !== undefined && this.clock - before < ADVISE.again) continue;
            this.advised.set(mover, this.clock);
            const bearing = (Math.atan2(east, -south) * 180) / Math.PI;
            const turn = headingDifference(state.heading, bearing);
            const direction = DIRECTIONS[Math.round((turn + 360) / 45) % 8];
            const miles = Math.max(0.5, Math.round((range / METRES_PER_NAUTICAL_MILE) * 2) / 2);
            const feet = Math.round((other.position.y * FEET_PER_METRE) / 100) * 100;
            const { name } = AIRCRAFT_SPECS[mover.type];
            this.tell(`注意，${direction} ${miles} 海里有一架${name}，高度 ${feet} 英尺。`);
            return;
        }
    }
}
