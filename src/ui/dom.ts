/** Minimal DOM helpers. */

type Child = Node | string;

export function element<K extends keyof HTMLElementTagNameMap>(
    tag: K,
    className = "",
    ...children: Child[]
): HTMLElementTagNameMap[K] {
    const node = document.createElement(tag);
    if (className) node.className = className;
    node.append(...children);
    return node;
}

export function button(label: string, onClick: () => void, className = "button") {
    const node = element("button", className, label);
    node.type = "button";
    node.addEventListener("click", onClick);
    return node;
}

/** Asks once more before it does something that cannot be undone. */
export function confirmButton(label: string, question: string, onClick: () => void) {
    let asked = false;
    const node = button(label, () => {
        if (asked) {
            onClick();
            return;
        }
        asked = true;
        node.textContent = question;
        node.classList.add("asking");
    });
    node.addEventListener("blur", () => {
        asked = false;
        node.textContent = label;
        node.classList.remove("asking");
    });
    return node;
}

export const keycap = (label: string) => element("kbd", "", label);

/** Writes text only when it changed, to keep layout work low. */
export function setText(node: HTMLElement, text: string): void {
    if (node.textContent !== text) node.textContent = text;
}
