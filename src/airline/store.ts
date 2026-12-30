/** Keeps the company in the browser, and in a file for another browser. */
import { randomSeed } from "../game/random";
import { newCompany, parseCompany, type Company } from "./company";

/** From an earlier name of the game; another key would lose the companies already saved. */
const STORAGE_KEY = "yuncheng-airline";
const FILE_NAME = "传奇机长经营存档.json";

export function loadCompany(): Company {
    try {
        const stored = parseCompany(localStorage.getItem(STORAGE_KEY) ?? "");
        if (stored) return stored;
    } catch {
        // Storage can be unavailable for file:// pages; the company then lasts until closing.
    }
    return newCompany(randomSeed());
}

/** Returns false when the browser does not keep it. */
export function saveCompany(company: Company): boolean {
    try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(company));
        return true;
    } catch {
        return false;
    }
}

export function exportCompany(company: Company): void {
    const text = JSON.stringify(company, null, 2);
    const link = document.createElement("a");
    link.href = URL.createObjectURL(new Blob([text], { type: "application/json" }));
    link.download = FILE_NAME;
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 10000);
}

/** Lets the player choose a file; null when it is not a saved company. */
export function importCompany(done: (company: Company | null) => void): void {
    const input = document.createElement("input");
    input.type = "file";
    input.accept = ".json,application/json";
    input.addEventListener("change", async () => {
        const [file] = input.files ?? [];
        if (file) done(parseCompany(await file.text()));
    });
    input.click();
}
