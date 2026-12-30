/** The company's office: money, fleet, jobs and airports, and the bill after a flight. */
import {
    activePlane,
    complete,
    planeOf,
    resalePrice,
    type Company,
    type OwnedPlane,
} from "../airline/company";
import { clock } from "../airline/flight";
import { airportById, destinations, JOB_KINDS, type Job } from "../airline/jobs";
import {
    AIRPORT_PRICES,
    moneyText,
    PLANE_ORDER,
    PLANES,
    START_MONEY,
    type PlaneType,
} from "../airline/prices";
import type { Settlement } from "../airline/settlement";
import { AIRCRAFT_SPECS } from "../core/aircraft-specs";
import type { TimeOfDay } from "../core/types";
import type { Settings } from "../game/settings";
import { FEET_PER_METRE } from "../game/runway";
import { landingRefusal } from "../route/suitability";
import { button, confirmButton, element } from "./dom";
import { difficultyField } from "./fields";
import type { Menus } from "./menus";

export interface OfficeActions {
    choose(type: PlaneType): void;
    buy(type: PlaneType): void;
    sell(type: PlaneType): void;
    openAirport(id: string): void;
    fly(job: Job): void;
    ferry(to: string): void;
    refresh(): void;
    save(): void;
    load(): void;
    restart(): void;
    leave(): void;
}

const TIMES: Record<TimeOfDay, string> = {
    dawn: "清晨",
    noon: "正午",
    dusk: "黄昏",
    night: "夜里",
};

function weatherText({ weather, sky, kind }: Job, elevation: number): string {
    if (kind !== "weather") return `风 ${weather.windSpeed} 节`;
    if (sky.ceiling !== null) {
        const feet = Math.round(((sky.ceiling - elevation) * FEET_PER_METRE) / 50) * 50;
        return `下雨，云底只有 ${feet} 英尺`;
    }
    return `下雨，侧风 ${weather.windSpeed} 节，阵风 ${weather.gustSpeed} 节`;
}

export class Office {
    constructor(
        private readonly menus: Menus,
        private readonly settings: Settings,
        private readonly actions: OfficeActions
    ) {}

    show(company: Company, jobs: Job[], notice: string): void {
        const { actions } = this;
        const plane = activePlane(company);
        const spec = AIRCRAFT_SPECS[plane.type];
        const hours = (company.flown / 3600).toFixed(1);
        const flown = company.flights
            ? `飞了 ${company.flights} 班，${hours} 小时`
            : "接一张单子，飞过去，落地停稳后结账";
        const done = complete(company) ? "　飞机买齐了，机场也全开通了" : "";
        const row = element(
            "div",
            "row",
            button("返回主菜单", () => actions.leave()),
            button("操作说明", () => this.menus.showControls("office")),
            button("导出存档", () => actions.save()),
            button("导入存档", () => actions.load()),
            confirmButton("从头再来", "确定清空公司？", () => actions.restart())
        );
        this.menus.showOffice(
            () => this.show(company, jobs, ""),
            element("h1", "", "经营模式"),
            element("p", "money", moneyText(company.money)),
            element("p", "subtitle", `${flown}${done}`),
            ...(notice ? [element("p", "refused", notice)] : []),
            element("h3", "", "飞机"),
            this.fleet(company, plane),
            element("h3", "", `${airportById(plane.at).name}的单子　${spec.name}`),
            ...this.jobs(company, plane, jobs),
            element("h3", "", "机场"),
            this.airports(company, plane.type),
            element("h3", "", "难度"),
            element(
                "div",
                "fields",
                difficultyField(this.settings, () => this.menus.settingsChanged())
            ),
            row
        );
    }

    private fleet(company: Company, active: OwnedPlane): HTMLElement {
        const cards = element("div", "cards aircraft fleet");
        for (const type of PLANE_ORDER) {
            const { name } = AIRCRAFT_SPECS[type];
            const { price, seats } = PLANES[type];
            const own = planeOf(company, type);
            const title = element("strong", "", name);
            const size = element("span", "", `${seats} 座`);
            if (own) {
                const selected = own === active;
                const choose = () => !selected && this.actions.choose(type);
                const card = button("", choose, selected ? "card selected" : "card");
                card.setAttribute("aria-pressed", String(selected));
                card.append(title, size, element("em", "", `停在${airportById(own.at).name}`));
                cards.append(card);
                continue;
            }
            const card = element("div", "card offer", title, size);
            const buy = confirmButton(`买　${moneyText(price)}`, "确定买？", () =>
                this.actions.buy(type)
            );
            buy.disabled = company.money < price;
            card.append(buy);
            cards.append(card);
        }
        return cards;
    }

    private jobs(company: Company, plane: OwnedPlane, jobs: Job[]): HTMLElement[] {
        const cards = element("div", "cards jobs");
        for (const job of jobs) {
            const to = airportById(job.to);
            const { name, note } = JOB_KINDS[job.kind];
            const card = button("", () => this.actions.fly(job), "card");
            const minutes = `${job.passengers} 位乘客，计划 ${clock(job.planned)}`;
            const weather = `${TIMES[job.timeOfDay]}，${weatherText(job, to.elevation)}`;
            card.append(
                element("strong", "", `去${to.name}`),
                element("em", "", `${name}　${moneyText(job.pay)}`),
                element("span", "", minutes),
                element("span", "", note && job.kind !== "night" ? `${weather}；${note}` : weather)
            );
            cards.append(card);
        }
        const row = element("div", "row");
        const places = destinations(plane.type, plane.at, company.airports);
        if (jobs.length) row.append(button("换一批单子", () => this.actions.refresh()));
        for (const { id, name } of places) {
            row.append(button(`空飞去${name}`, () => this.actions.ferry(id)));
        }
        if (plane.type !== "c172") {
            const price = moneyText(resalePrice(plane.type));
            const sell = () => this.actions.sell(plane.type);
            row.append(confirmButton("卖掉这架飞机", `确定卖 ${price}？`, sell));
        }
        if (jobs.length) return [cards, row];
        const text = "已开通的机场里没有它能去的地方。先开通一座跑道够长的机场。";
        return [element("p", "refused", text), row];
    }

    private airports(company: Company, type: PlaneType): HTMLElement {
        const cards = element("div", "cards places");
        for (const id of Object.keys(AIRPORT_PRICES)) {
            const airport = airportById(id);
            const refused = landingRefusal(AIRCRAFT_SPECS[type], airport);
            const title = element("strong", "", airport.name);
            const length = element("span", "", refused ?? `跑道 ${airport.runwayLength} 米`);
            const card = element("div", "card offer", title, length);
            if (company.airports.includes(id)) {
                card.append(element("em", "", "已开通"));
            } else {
                const price = AIRPORT_PRICES[id];
                const open = () => this.actions.openAirport(id);
                const node = confirmButton(`开通　${moneyText(price)}`, "确定开通？", open);
                node.disabled = company.money < price;
                card.append(node);
            }
            cards.append(card);
        }
        return cards;
    }

    showSettlement(result: Settlement, money: number, done: () => void): void {
        const table = element("table");
        for (const [label, amount] of result.rows) {
            const cells = [element("td", "", label), element("td", "value", amount)];
            table.append(element("tr", "", ...cells));
        }
        const total = `${result.net > 0 ? "+" : ""}${moneyText(result.net)}`;
        const bad = result.net < 0;
        const poor = money < START_MONEY && bad ? "钱不够付时扣到 0 为止，不会欠债。" : "";
        this.menus.showBill(
            element("h2", "", result.title),
            element("p", bad ? "grade bad" : "grade", total),
            table,
            element("p", "subtitle", `${result.note}${poor}`),
            element("p", "", `账上还有 ${moneyText(money)}`),
            element("div", "row", button("回公司", done, "button primary"))
        );
    }
}
