/** Menu screens: loading, main menu, pause, settings, controls and result cards. */
import type { TimeOfDay } from "../core/types";
import type { LandingReport } from "../game/scoring";
import { AIRCRAFT_SPECS } from "../core/aircraft-specs";
import { scenariosFor, type ScenarioId } from "../game/scenarios";
import { aircraftCards } from "./aircraft-cards";
import type { Settings } from "../game/settings";
import { controlsTable } from "./controls-page";
import { button, element } from "./dom";
import { select, settingsFields, weatherFields } from "./fields";

export interface MenuActions {
    start(id: ScenarioId): void;
    aircraftChanged(): void;
    resume(): void;
    restart(): void;
    quit(): void;
    settingsChanged(): void;
}

const touchdownPoint = (metres: number) =>
    `跑道头${metres < 0 ? "前" : "后"} ${Math.abs(Math.round(metres))} 米`;

type ScreenName = "none" | "loading" | "main" | "pause" | "settings" | "controls" | "result";

export class Menus {
    readonly root = element("div");
    current: ScreenName = "none";
    private returnTo: "main" | "pause" = "main";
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
            element("h1", "", "天鹰模拟飞行"),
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
        for (const scenario of scenariosFor(settings.aircraft)) {
            const card = button("", () => this.actions.start(scenario.id), "card");
            card.append(
                element("strong", "", scenario.title),
                element("span", "", scenario.summary)
            );
            cards.append(card);
        }
        const difficulty = select(
            "难度",
            [
                ["beginner", "新手：自动协调、松杆保持姿态"],
                ["standard", "标准：自动协调方向舵"],
                ["realistic", "真实：没有任何辅助"],
            ],
            settings.difficulty,
            (value) => {
                settings.difficulty = value as Settings["difficulty"];
                changed();
            }
        );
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
            element("h1", "", "天鹰模拟飞行"),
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

    showPause(): void {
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

    showControls(returnTo: "main" | "pause"): void {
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

    showSettings(returnTo: "main" | "pause"): void {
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

    showLanding(report: LandingReport): void {
        const table = element("table");
        const offset = Math.abs(report.centrelineOffset).toFixed(1);
        const side = report.centrelineOffset > 0 ? "偏右" : "偏左";
        const rows: [string, string][] = [
            ["接地下沉率", `${Math.round(report.sinkRate)} 英尺/分`],
            ["接地速度", `${Math.round(report.speed)} 节`],
            ["偏离中线", `${side} ${offset} 米`],
            ["接地点", touchdownPoint(report.distancePastThreshold)],
            ["弹跳次数", `${report.bounces} 次`],
            ["偏流角", `${Math.abs(report.crabAngle).toFixed(1)} 度`],
        ];
        for (const [name, value] of rows) {
            const cells = [element("td", "", name), element("td", "value", value)];
            table.append(element("tr", "", ...cells));
        }
        this.showResult(
            element("h2", "", `落地评分　${report.runwayName}`),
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
