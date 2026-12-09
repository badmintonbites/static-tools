import "@fontsource/manrope/400.css";
import "@fontsource/manrope/600.css";
import "@fontsource/manrope/700.css";
import "@fontsource/syne/700.css";
import {
  formatColumnList,
  type JoinDelimiter,
  type QuoteStyle,
} from "./lib/listText";
import { formatSoftPaste, getUiMessages } from "./lib/uiMessages";
import "./styles/main.css";

const ui = getUiMessages();

const input = document.querySelector<HTMLTextAreaElement>("#input");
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

function selectedQuote(): QuoteStyle {
  const checked = document.querySelector<HTMLInputElement>(
    'input[name="quote"]:checked',
  );
  if (checked?.value === "double") {
    return "double";
  }
  if (checked?.value === "none") {
    return "none";
  }
  return "single";
}

function selectedDelimiter(): JoinDelimiter {
  const checked = document.querySelector<HTMLInputElement>(
    'input[name="delimiter"]:checked',
  );
  if (checked?.value === "semicolon") {
    return "semicolon";
  }
  if (checked?.value === "newline") {
    return "newline";
  }
  if (checked?.value === "space") {
    return "space";
  }
  return "comma";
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
  const result = formatColumnList(input.value, {
    quote: selectedQuote(),
    delimiter: selectedDelimiter(),
  });
  lastCopyText = result.text;
  output.textContent = result.text;
  outputPanel.hidden = false;
  copyButton.disabled = result.text.length === 0;
  if (result.lineCount === 0) {
    setStatus(ui.text!.columnList.empty);
  } else {
    const parts = [
      `${result.lineCount} item${result.lineCount === 1 ? "" : "s"}`,
      selectedQuote() === "none" ? "no quotes" : `${selectedQuote()} quotes`,
      selectedDelimiter(),
    ];
    if (result.warning) {
      parts.push(result.warning);
    }
    setStatus(parts.join(" · "));
  }
}

function clearAll(): void {
  resetCopyChrome();
  if (input) {
    input.value = "";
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
  document.querySelector<HTMLInputElement>(
    'input[name="quote"][value="single"]',
  )!.checked = true;
  document.querySelector<HTMLInputElement>(
    'input[name="delimiter"][value="comma"]',
  )!.checked = true;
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
document.querySelectorAll('input[name="quote"], input[name="delimiter"]').forEach((el) => {
  el.addEventListener("change", render);
});
clearButton?.addEventListener("click", clearAll);
copyButton?.addEventListener("click", copyResult);
