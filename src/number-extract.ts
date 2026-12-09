import "@fontsource/manrope/400.css";
import "@fontsource/manrope/600.css";
import "@fontsource/manrope/700.css";
import "@fontsource/syne/700.css";
import {
  extractNumbersAndPrices,
  formatCentsMoney,
  type CurrencyCode,
} from "./lib/extractText";
import { formatSoftPaste, getUiMessages } from "./lib/uiMessages";
import "./styles/main.css";

const ui = getUiMessages();

const input = document.querySelector<HTMLTextAreaElement>("#input");
const includeBare = document.querySelector<HTMLInputElement>("#include-bare");
const outputPanel = document.querySelector<HTMLElement>("#output-panel");
const output = document.querySelector<HTMLElement>("#output");
const meta = document.querySelector<HTMLElement>("#meta");
const clearButton = document.querySelector<HTMLButtonElement>("#clear");
const copyButton = document.querySelector<HTMLButtonElement>("#copy");

let lastCopyText = "";
let lastStatusMessage = "";
let copyLabelTimeoutId: number | undefined;
let metaRestoreTimeoutId: number | undefined;
let copyGeneration = 0;
const COPY_LABEL = ui.copy;

function setStatus(message: string): void {
  lastStatusMessage = message;
  if (meta) {
    meta.textContent = message;
  }
}

function resetCopyChrome(): void {
  copyGeneration += 1;
  window.clearTimeout(copyLabelTimeoutId);
  window.clearTimeout(metaRestoreTimeoutId);
  if (copyButton) {
    copyButton.textContent = COPY_LABEL;
  }
}

function render(): void {
  if (!input || !outputPanel || !output || !copyButton) {
    return;
  }
  resetCopyChrome();
  const result = extractNumbersAndPrices(input.value, {
    includeBareNumbers: includeBare?.checked === true,
  });
  lastCopyText = result.text;
  output.textContent = result.text;
  outputPanel.hidden = false;
  copyButton.disabled = result.text.length === 0;

  if (input.value.trim().length === 0) {
    setStatus(ui.text!.number.empty);
    return;
  }

  if (result.money.length === 0 && result.bare.length === 0) {
    setStatus(ui.text!.number.none);
    return;
  }

  const parts: string[] = [];
  if (result.money.length > 0) {
    parts.push(
      `${result.money.length} amount${result.money.length === 1 ? "" : "s"}`,
    );
  }
  if (result.bare.length > 0) {
    parts.push(
      `${result.bare.length} number${result.bare.length === 1 ? "" : "s"}`,
    );
  }
  const currencies = Object.keys(result.totalsByCurrency) as CurrencyCode[];
  for (const currency of currencies) {
    const cents = result.totalsByCurrency[currency]!;
    parts.push(`${currency} ${formatCentsMoney(cents, currency)}`);
  }
  if (result.bare.length > 0) {
    parts.push(`sum ${result.bareSum}`);
  }
  if (currencies.length > 1) {
    parts.push("mixed currencies");
  }
  if (result.warning) {
    parts.push(result.warning);
  }
  setStatus(parts.join(" · "));
}

function clearAll(): void {
  resetCopyChrome();
  if (input) {
    input.value = "";
  }
  if (includeBare) {
    includeBare.checked = false;
  }
  lastCopyText = "";
  if (output) {
    output.textContent = "";
  }
  if (outputPanel) {
    outputPanel.hidden = true;
  }
  if (copyButton) {
    copyButton.disabled = true;
  }
  setStatus("");
  input?.focus();
}

function showCopyFailure(): void {
  if (!copyButton || !meta) {
    return;
  }
  copyButton.textContent = ui.copyFailed;
  meta.textContent = ui.clipboardDenied;
  window.clearTimeout(copyLabelTimeoutId);
  copyLabelTimeoutId = window.setTimeout(() => {
    copyButton.textContent = COPY_LABEL;
  }, 2000);
  window.clearTimeout(metaRestoreTimeoutId);
  metaRestoreTimeoutId = window.setTimeout(() => {
    meta.textContent = lastStatusMessage;
  }, 2000);
}

function copyResult(): void {
  render();
  const text = lastCopyText;
  if (!text || !copyButton) {
    return;
  }
  const clipboard = navigator.clipboard;
  if (!clipboard || typeof clipboard.writeText !== "function") {
    showCopyFailure();
    return;
  }
  const generation = ++copyGeneration;
  void clipboard.writeText(text).then(
    () => {
      if (generation !== copyGeneration) {
        return;
      }
      copyButton.textContent = ui.copied;
      window.clearTimeout(copyLabelTimeoutId);
      copyLabelTimeoutId = window.setTimeout(() => {
        copyButton.textContent = COPY_LABEL;
      }, 1200);
    },
    () => {
      if (generation !== copyGeneration) {
        return;
      }
      showCopyFailure();
    },
  );
}

input?.addEventListener("input", render);
includeBare?.addEventListener("change", render);
clearButton?.addEventListener("click", clearAll);
copyButton?.addEventListener("click", copyResult);
