/** Menu screens: loading, main menu, pause, settings, controls and result cards. */
import type { TimeOfDay } from "../core/types";
import { cancellationCost } from "../airline/settlement";
import { airportById, type Job } from "../airline/jobs";
import { moneyText } from "../airline/prices";
import type { Report } from "../game/reports";
import { AIRCRAFT_SPECS } from "../core/aircraft-specs";
import { menuScenarios, type ScenarioId } from "../game/scenarios";
import { aircraftCards } from "./aircraft-cards";
import type { Settings } from "../game/settings";
import { controlsTable } from "./controls-page";
import { button, confirmButton, element } from "./dom";
import { difficultyField, select, settingsFields, weatherFields } from "./fields";

export interface MenuActions {
    start(id: ScenarioId): void;
    openAirline(): void;
    aircraftChanged(): void;
    resume(): void;
    restart(): void;
    quit(): void;
    settingsChanged(): void;
}

type ScreenName =
    "none" | "loading" | "main" | "office" | "pause" | "settings" | "controls" | "result";
type ReturnScreen = "main" | "office" | "pause";

export class Menus {
    readonly root = element("div");
    current: ScreenName = "none";
    /** The job being flown for the company. */
    duty: Job | null = null;
    private returnTo: ReturnScreen = "main";
    private reopenOffice = () => {};
    private readonly progressBar = element("div");
    private readonly progressLabel = element("p", "subtitle", "准备中");

    constructor(
        private readonly settings: Settings,
        private readonly actions: MenuActions
    ) {
        this.root.addEventListener("keydown", (event) => this.moveFocus(event));
    }

    showLoading(): void {
        const progress = element("div", "progress", this.progressBar);
        this.show(
            "loading",
            "screen dim",
            "sheet narrow",
            element("h1", "", "云程模拟飞行"),
            progress,
            this.progressLabel
        );
    }

    setProgress(fraction: number, label: string): void {
        this.progressBar.style.width = `${Math.round(fraction * 100)}%`;
        this.progressLabel.textContent = `${label}　${Math.round(fraction * 100)}%`;
    }

    showMessage(title: string, text: string): void {
        this.show(
            "loading",
            "screen dim",
            "sheet narrow",
            element("h2", "", title),
            element("p", "", text)
        );
    }

    showMain(): void {
        const settings = this.settings;
        const changed = () => this.actions.settingsChanged();
        const cards = element("div", "cards");
        for (const scenario of menuScenarios(settings.aircraft)) {
            const card = button("", () => this.actions.start(scenario.id), "card");
            card.append(
                element("strong", "", scenario.title),
                element("span", "", scenario.summary)
            );
            cards.append(card);
        }
        const difficulty = difficultyField(settings, changed);
        const time = select(
            "时间",
            [
                ["dawn", "清晨"],
                ["noon", "正午"],
                ["dusk", "黄昏"],
                ["night", "夜晚"],
            ],
            settings.timeOfDay,
            (value) => {
                settings.timeOfDay = value as TimeOfDay;
                changed();
            }
        );
        this.show(
            "main",
            "screen main",
            "sheet",
            element("h1", "", "云程模拟飞行"),
            element(
                "div",
                "row",
                button("经营模式：接单赚钱，买飞机，开机场", () => this.actions.openAirline())
            ),
            element("h3", "", "选择飞机"),
            aircraftCards(settings.aircraft, (id) => {
                settings.aircraft = id;
                changed();
                this.actions.aircraftChanged();
            }),
            element("h3", "", `选择场景　${AIRCRAFT_SPECS[settings.aircraft].name}`),
            cards,
            element("h3", "", "难度与时间"),
            element("div", "fields", difficulty, time),
            element("h3", "", "天气"),
            weatherFields(settings, changed),
            element(
                "div",
                "row",
                button("操作说明", () => this.showControls("main")),
                button("设置", () => this.showSettings("main"))
            )
        );
    }

    /** `reopen` draws the page again after the controls have been looked up. */
    showOffice(reopen: () => void, ...content: HTMLElement[]): void {
        this.reopenOffice = reopen;
        this.show("office", "screen main", "sheet", ...content);
    }

    showBill(...content: HTMLElement[]): void {
        this.show("result", "screen dim", "sheet narrow", ...content);
    }

    settingsChanged(): void {
        this.actions.settingsChanged();
    }

    /** A flight for the company is not repeated; it can only be given up. */
    private showDutyPause(job: Job): void {
        const cost = cancellationCost(job);
        const question = cost ? `确定放弃，赔 ${moneyText(cost)}？` : "确定放弃？";
        this.show(
            "pause",
            "screen dim",
            "sheet narrow",
            element("h2", "", `已暂停　去${airportById(job.to).name}`),
            element(
                "div",
                "row",
                button("继续飞行", () => this.actions.resume(), "button primary"),
                button("操作说明", () => this.showControls("pause")),
                button("设置", () => this.showSettings("pause")),
                confirmButton("放弃这一班", question, () => this.actions.quit())
            )
        );
    }

    showPause(): void {
        if (this.duty) {
            this.showDutyPause(this.duty);
            return;
        }
        this.show(
            "pause",
            "screen dim",
            "sheet narrow",
            element("h2", "", "已暂停"),
            element(
                "div",
                "row",
                button("继续飞行", () => this.actions.resume(), "button primary"),
                button("重新开始", () => this.actions.restart()),
                button("操作说明", () => this.showControls("pause")),
                button("设置", () => this.showSettings("pause")),
                button("返回主菜单", () => this.actions.quit())
            )
        );
    }

    showControls(returnTo: ReturnScreen): void {
        this.returnTo = returnTo;
        this.show(
            "controls",
            "screen dim",
            "sheet",
            element("h2", "", "操作说明"),
            controlsTable(),
            element(
                "div",
                "row",
                button("返回", () => this.back(), "button primary")
            )
        );
    }

    showSettings(returnTo: ReturnScreen): void {
        this.returnTo = returnTo;
        this.show(
            "settings",
            "screen dim",
            "sheet narrow",
            element("h2", "", "设置"),
            settingsFields(this.settings, () => this.actions.settingsChanged()),
            element(
                "div",
                "row",
                button("返回", () => this.back(), "button primary")
            )
        );
    }

    showReport(report: Report): void {
        const table = element("table");
        for (const [name, value] of report.rows) {
            const cells = [element("td", "", name), element("td", "value", value)];
            table.append(element("tr", "", ...cells));
        }
        this.showResult(
            element("h2", "", report.title),
            element("p", "grade", `${report.grade}　${report.score} 分`),
            table,
            element("p", "", report.advice)
        );
    }

    showCrash(reason: string): void {
        this.showResult(element("p", "grade bad", "坠毁"), element("p", "", reason));
    }

    private showResult(...content: HTMLElement[]): void {
        const retry = button("再试一次", () => this.actions.restart(), "button primary");
        const row = element(
            "div",
            "row",
            retry,
            button("返回主菜单", () => this.actions.quit())
        );
        if (!content[0].classList.contains("bad")) {
            row.append(button("继续", () => this.actions.resume()));
        }
        this.show("result", "screen dim", "sheet narrow", ...content, row);
        retry.focus();
    }

    hide(): void {
        this.current = "none";
        this.root.replaceChildren();
    }

    back(): void {
        if (this.returnTo === "main") this.showMain();
        else if (this.returnTo === "office") this.reopenOffice();
        else this.showPause();
    }

    private show(name: ScreenName, screen: string, sheet: string, ...content: HTMLElement[]) {
        this.current = name;
        const panel = element("div", sheet, ...content);
        this.root.replaceChildren(element("div", screen, panel));
        panel.querySelector<HTMLElement>("button")?.focus({ preventScroll: true });
    }

    /** Arrow keys walk through buttons; sliders and lists keep their own arrow behaviour. */
    private moveFocus(event: KeyboardEvent): void {
        const step = { ArrowUp: -1, ArrowLeft: -1, ArrowDown: 1, ArrowRight: 1 }[event.key];
        const active = document.activeElement;
        if (!step || !(active instanceof HTMLButtonElement)) return;
        const items = [...this.root.querySelectorAll<HTMLElement>("button, select, input")];
        const next = items[(items.indexOf(active) + step + items.length) % items.length];
        next?.focus();
        event.preventDefault();
    }
}
