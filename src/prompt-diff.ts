import "@fontsource/manrope/400.css";
import "@fontsource/manrope/600.css";
import "@fontsource/manrope/700.css";
import "@fontsource/syne/700.css";
import { diffPrompts, SOFT_CHAR_COUNT } from "./lib/promptDiff";
import { formatSoftPaste, getUiMessages } from "./lib/uiMessages";
import "./styles/main.css";

const ui = getUiMessages();
const before = document.querySelector<HTMLTextAreaElement>("#before");
const after = document.querySelector<HTMLTextAreaElement>("#after");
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

function softWarn(charCount: number): string | undefined {
  if (charCount <= SOFT_CHAR_COUNT) {
    return undefined;
  }
  return formatSoftPaste(ui.softPaste, charCount);
}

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
    copyButton.textContent = ui.copy;
  }
}

function render(): void {
  if (!before || !after || !outputPanel || !output || !copyButton) {
    return;
  }
  resetCopyChrome();
  const a = before.value;
  const b = after.value;
  const result = diffPrompts(a, b);
  lastCopyText = result.text;
  output.textContent = result.text;
  outputPanel.hidden = false;
  copyButton.disabled = result.text.length === 0;
  const warning = softWarn(a.length + b.length);

  if (a.trim().length === 0 && b.trim().length === 0) {
    setStatus(ui.promptDiff.empty);
    return;
  }
  if (a.trim().length === 0 || b.trim().length === 0) {
    setStatus(
      warning
        ? `${ui.promptDiff.bothSides} · ${warning}`
        : ui.promptDiff.bothSides,
    );
    return;
  }

  const parts = [
    `+${result.added}`,
    `−${result.removed}`,
    ui.promptDiff.unchanged.replaceAll("{n}", String(result.unchanged)),
  ];
  if (warning) {
    parts.push(warning);
  }
  setStatus(parts.join(" · "));
}

function clearAll(): void {
  resetCopyChrome();
  if (before) {
    before.value = "";
  }
  if (after) {
    after.value = "";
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
  before?.focus();
}

function showCopyFailure(): void {
  if (!copyButton || !meta) {
    return;
  }
  copyButton.textContent = ui.copyFailed;
  meta.textContent = ui.clipboardDenied;
  window.clearTimeout(copyLabelTimeoutId);
  copyLabelTimeoutId = window.setTimeout(() => {
    copyButton.textContent = ui.copy;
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
        copyButton.textContent = ui.copy;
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

before?.addEventListener("input", render);
after?.addEventListener("input", render);
clearButton?.addEventListener("click", clearAll);
copyButton?.addEventListener("click", copyResult);
render();
