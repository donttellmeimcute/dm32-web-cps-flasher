// SPDX-License-Identifier: MIT
// The public endpoint returns display names only. Keep rendering independent of radio operations.
const panel = document.querySelector("[data-kofi-supporters]");

async function showSupporters(panel) {
    const response = await fetch("https://dm32-kofi-supporters.rkurogata.workers.dev/supporters", {
        credentials: "omit",
        referrerPolicy: "no-referrer",
        cache: "no-store",
        redirect: "error",
        signal: AbortSignal.timeout(5000)
    });
    if (!response.ok) throw new Error("Feed unavailable");
    const { supporters } = await response.json();
    if (!Array.isArray(supporters)) throw new Error("Invalid feed");

    const names = new Set();
    for (const value of supporters) {
        if (typeof value !== "string") continue;
        const name = value.trim();
        if (name && name.length <= 120 && !name.includes("@")) names.add(name);
    }
    if (!names.size) return false;

    const list = panel.querySelector("ul");
    for (const name of [...names].sort(new Intl.Collator(document.documentElement.lang).compare)) {
        const item = document.createElement("li");
        const label = document.createElement("bdi");
        label.textContent = name;
        item.append(label);
        list.append(item);
    }
    return true;
}

const button = document.getElementById("show-supporters");
if (button && panel && location.origin === "https://donttellmeimcute.github.io") {
    panel.hidden = false;
    button.addEventListener("click", async () => {
        button.disabled = true;
        const status = panel.querySelector('[role="status"]');
        status.textContent = "";
        try {
            if (await showSupporters(panel)) button.hidden = true;
            else status.textContent = button.dataset.empty;
        } catch {
            status.textContent = button.dataset.failure;
            button.disabled = false;
        }
    });
}
