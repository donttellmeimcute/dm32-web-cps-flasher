// SPDX-License-Identifier: MIT
// Remove only this app's stored data, without deleting unrelated databases or caches on github.io.
function removeKeys(store, names, prefixes) {
    const keys = [];
    for (let i = 0; i < store.length; i++) {
        const key = store.key(i);
        if (key && (names.includes(key) || prefixes.some(prefix => key.startsWith(prefix)))) keys.push(key);
    }
    for (const key of keys) store.removeItem(key);
}

// Clear just the known store. Other tabs can keep handles open, which would block deleteDatabase.
// Abort creation on a clean profile instead of leaving an empty database with no schema.
function clearStore(name, store) {
    return new Promise((resolve, reject) => {
        const request = indexedDB.open(name);
        let absent = false;
        request.onupgradeneeded = () => {
            absent = true;
            request.transaction.abort();
        };
        request.onerror = event => {
            event.preventDefault();
            if (absent && request.error?.name === "AbortError") resolve();
            else reject(request.error);
        };
        let blocked = false;
        request.onblocked = () => {
            blocked = true;
            reject(new Error("Close other tabs"));
        };
        request.onsuccess = () => {
            const db = request.result;
            try {
                if (blocked) return;
                const tx = db.transaction(store, "readwrite");
                tx.oncomplete = () => resolve();
                tx.onabort = () => reject(tx.error);
                tx.objectStore(store).clear();
            } catch (error) {
                reject(error);
            } finally {
                db.close();
            }
        };
    });
}

const actions = {
    preferences() {
        removeKeys(localStorage, ["rfoundry-theme", "rfoundry-lang", "rfoundry-winusb-ok",
            "rfoundry-editor-keep-identity", "rfoundry-editor-radioid", "rfoundry-radioid-api-key"],
            ["rfoundry-editor-iddb-convert:"]);
        removeKeys(sessionStorage, ["rfoundry.betaNoticeSeen", "rfoundry-flash-version"],
            ["rfoundry-editor-update:"]);
    },
    draft: () => clearStore("rfoundry-codeplug-editor", "draft"),
    async recovery() {
        await clearStore("rfoundry-flasher", "codecs");
        removeKeys(localStorage, [], ["rfoundry-key-"]);
    },
};

for (const button of document.querySelectorAll("button[data-erase]")) {
    const status = button.parentElement.querySelector('[role="status"]');
    button.addEventListener("click", async () => {
        if (!window.confirm(button.dataset.confirm)) return;
        status.textContent = "";
        button.disabled = true;
        try {
            await actions[button.dataset.erase]();
            status.textContent = document.body.dataset.success;
        } catch {
            status.textContent = document.body.dataset.failure;
        } finally {
            button.disabled = false;
        }
    });
}
