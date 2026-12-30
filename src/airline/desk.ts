/** Runs the airline game: the office, the flights and the money in between. */
import type { World } from "../core/types";
import type { Game } from "../game/game";
import { randomSeed } from "../game/random";
import { Office } from "../ui/office";
import {
    activePlane,
    book,
    buyPlane,
    newCompany,
    openAirport,
    sellPlane,
    type Company,
} from "./company";
import { AirlineFlight } from "./flight";
import { airportById, drawJobs, ferryJob, type Job } from "./jobs";
import type { PlaneType } from "./prices";
import { settle, type Outcome } from "./settlement";
import { exportCompany, importCompany, loadCompany, saveCompany } from "./store";

export class AirlineDesk {
    company: Company = loadCompany();
    flight: AirlineFlight | null = null;
    /** The flight is over and its bill lies on the table. */
    private settled = false;
    private notice = "";
    private readonly office: Office;

    constructor(
        private readonly game: Game,
        private readonly world: World
    ) {
        this.office = new Office(game.menus, game.settings, {
            choose: (type) => this.choose(type),
            buy: (type) => this.change((company) => buyPlane(company, type)),
            sell: (type) => this.change((company) => sellPlane(company, type)),
            openAirport: (id) => this.change((company) => openAirport(company, id)),
            fly: (job) => this.fly(job),
            ferry: (to) => this.ferry(to),
            refresh: () => {
                this.company.seed = randomSeed();
                this.show();
            },
            save: () => exportCompany(this.company),
            load: () => this.load(),
            restart: () => {
                this.company = newCompany(randomSeed());
                this.open();
            },
            leave: () => game.showMainMenu(),
        });
    }

    /** What the pilot has to keep in mind, for the top of the screen. */
    get label(): string {
        return this.flight?.label ?? "";
    }

    /** Another kind of flight begins, or the main menu. */
    leave(): void {
        this.flight = null;
        this.settled = false;
        this.game.menus.duty = null;
    }

    /** The office, with the chosen aircraft standing at its airport behind it. */
    open(): void {
        const { type, at } = activePlane(this.company);
        const airport = airportById(at);
        this.leave();
        this.game.withAircraft(type, () => {
            this.game.showBackdrop("transfer", {
                ...this.game.currentOptions(),
                aircraft: type,
                leg: { from: airport, to: airport },
            });
            this.show();
        });
    }

    private get place() {
        const { type, at } = activePlane(this.company);
        return { plane: type, from: at, terrain: this.world.sampler };
    }

    private show(): void {
        const { company, place } = this;
        const kept = saveCompany(company);
        const jobs = drawJobs(place, company.airports, company.seed);
        const unsaved = "浏览器不让保存，关掉网页前请先导出存档。";
        this.office.show(company, jobs, this.notice || (kept ? "" : unsaved));
        this.notice = "";
    }

    private choose(type: PlaneType): void {
        this.company.active = type;
        this.open();
    }

    private change(action: (company: Company) => boolean): void {
        const { active } = this.company;
        if (!action(this.company)) return;
        if (active === this.company.active) this.show();
        else this.open();
    }

    private load(): void {
        importCompany((company) => {
            this.notice = company ? "存档已读入。" : "这个文件不是经营模式的存档。";
            if (!company) {
                this.show();
                return;
            }
            this.company = company;
            this.open();
        });
    }

    private ferry(to: string): void {
        const job = ferryJob(this.place, to, this.company.seed);
        if (job) this.fly(job);
    }

    private fly(job: Job): void {
        const { game } = this;
        const to = airportById(job.to);
        game.startScenario("transfer", {
            aircraft: job.plane,
            timeOfDay: job.timeOfDay,
            weather: job.weather,
            sky: job.sky,
            seed: job.seed,
            leg: { from: airportById(job.from), to },
        });
        const { session } = game;
        this.flight = new AirlineFlight(job, session);
        game.menus.duty = job;
        session.route.setAirport(to, session.state);
    }

    /** Closes the books when the aircraft has come to a stop. */
    check(): void {
        const outcome = this.flight?.outcome();
        if (outcome) this.close(outcome);
    }

    /** False when the crash is none of the company's business. */
    crashed(reason: string): boolean {
        if (!this.flight) return false;
        this.close({ kind: "crashed", reason });
        return true;
    }

    /** Gives the flight up, or puts the bill away. False when there is neither. */
    dismiss(): boolean {
        if (this.settled) {
            this.open();
            return true;
        }
        if (!this.flight) return false;
        this.close({ kind: "cancelled" });
        return true;
    }

    /** True when there was a bill on the table. */
    putAway(): boolean {
        return this.settled && this.dismiss();
    }

    private close(outcome: Outcome): void {
        const { flight, company, game } = this;
        if (!flight) return;
        const { job, seconds } = flight;
        const result = settle(job, outcome);
        book(company, job.plane, result, seconds);
        company.seed = randomSeed();
        saveCompany(company);
        this.flight = null;
        this.settled = true;
        game.halt();
        // The impact sounds a little longer.
        if (outcome.kind !== "crashed") game.audio.setPaused(true);
        this.office.showSettlement(result, company.money, () => this.dismiss());
    }
}
