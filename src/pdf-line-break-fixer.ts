import "@fontsource/manrope/400.css";
import "@fontsource/manrope/600.css";
import "@fontsource/manrope/700.css";
import "@fontsource/syne/700.css";
import { fixPdfLineBreaks } from "./lib/pdfLineBreakFixer";
import { formatSoftPaste, getUiMessages } from "./lib/uiMessages";
import "./styles/main.css";

const ui = getUiMessages();

const input = document.querySelector<HTMLTextAreaElement>("#input");
const outputPanel = document.querySelector<HTMLElement>("#output-panel");
const output = document.querySelector<HTMLElement>("#output");
const meta = document.querySelector<HTMLElement>("#meta");
const fixButton = document.querySelector<HTMLButtonElement>("#fix");
const copyButton = document.querySelector<HTMLButtonElement>("#copy");
const clearButton = document.querySelector<HTMLButtonElement>("#clear");

let lastStatusMessage = "";
let copyLabelTimeoutId: number | undefined;
let metaRestoreTimeoutId: number | undefined;
let copyGeneration = 0;
const COPY_LABEL = ui.copy;

function setStatus(message: string): void {
  if (!meta) {
    return;
  }
  lastStatusMessage = message;
  meta.textContent = message;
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
  if (!input || !outputPanel || !output || !meta || !copyButton) {
    return;
  }

  resetCopyChrome();

  const result = fixPdfLineBreaks(input.value);
  output.textContent = result.text;
  outputPanel.hidden = false;
  copyButton.disabled = result.text.length === 0;
  setStatus(
    result.joinedBreakCount === 0
      ? ui.text!.pdf.none
      : `Joined ${result.joinedBreakCount} mid-sentence line break${
          result.joinedBreakCount === 1 ? "" : "s"
        }.`,
  );
}

function resetCopyLabelSoon(delayMs: number): void {
  if (!copyButton) {
    return;
  }
  window.clearTimeout(copyLabelTimeoutId);
  copyLabelTimeoutId = window.setTimeout(() => {
    copyButton.textContent = COPY_LABEL;
  }, delayMs);
}

function restoreMetaSoon(delayMs: number): void {
  if (!meta) {
    return;
  }
  window.clearTimeout(metaRestoreTimeoutId);
  metaRestoreTimeoutId = window.setTimeout(() => {
    meta.textContent = lastStatusMessage;
  }, delayMs);
}

function showCopyFailure(): void {
  if (!copyButton || !meta) {
    return;
  }
  copyButton.textContent = ui.copyFailed;
  meta.textContent = ui.clipboardDenied;
  resetCopyLabelSoon(2000);
  restoreMetaSoon(2000);
}

function copyResult(): void {
  if (!output || !copyButton || !meta) {
    return;
  }

  const text = output.textContent ?? "";
  const clipboard = navigator.clipboard;
  if (!clipboard || typeof clipboard.writeText !== "function") {
    showCopyFailure();
    return;
  }

  const generation = copyGeneration;
  try {
    void clipboard.writeText(text).then(
      () => {
        if (generation !== copyGeneration) {
          return;
        }
        window.clearTimeout(metaRestoreTimeoutId);
        meta.textContent = lastStatusMessage;
        copyButton.textContent = ui.copied;
        resetCopyLabelSoon(1200);
      },
      () => {
        if (generation !== copyGeneration) {
          return;
        }
        showCopyFailure();
      },
    );
  } catch {
    showCopyFailure();
  }
}

fixButton?.addEventListener("click", render);
input?.addEventListener("input", render);
copyButton?.addEventListener("click", copyResult);
clearButton?.addEventListener("click", () => {
  if (!input || !outputPanel || !meta || !copyButton || !output) {
    return;
  }
  resetCopyChrome();
  input.value = "";
  output.textContent = "";
  outputPanel.hidden = true;
  setStatus("");
  copyButton.disabled = true;
  input.focus();
});
