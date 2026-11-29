// SPDX-License-Identifier: MIT
const FLASHER_ORIGIN = "https://donttellmeimcute.github.io";
const COUNTER_API = "https://abacus.jasoncameron.dev";
const COUNTER_KEY = "donttellmeimcute-dm32-web-cps-flasher/page-views";

function requestCounter(operation) {
    return fetch(`${COUNTER_API}/${operation}/${COUNTER_KEY}`, {
        credentials: "omit",
        referrerPolicy: "no-referrer",
        cache: "no-store",
        keepalive: operation === "hit",
        signal: AbortSignal.timeout(5000)
    });
}

async function showTotal(output) {
    const response = await requestCounter("get");
    const { value, error } = await response.json();
    if (response.status === 404 && error === "Key not found") {
        output.textContent = "0";
    } else if (response.ok && Number.isSafeInteger(value) && value >= 0) {
        output.textContent = new Intl.NumberFormat("es-MX").format(value);
    } else {
        throw new Error("Invalid counter response");
    }
}

const output = document.getElementById("visit-total");
if (output) {
    showTotal(output).catch(() => {
        output.textContent = "Contador no disponible. Recarga la página para volver a intentar.";
    });
} else if (location.origin === FLASHER_ORIGIN && document.body.classList.contains("page-flash")) {
    const countVisit = () => requestCounter("hit").catch(() => {});
    if (document.prerendering) {
        document.addEventListener("prerenderingchange", countVisit, { once: true });
    } else {
        countVisit();
    }
}
