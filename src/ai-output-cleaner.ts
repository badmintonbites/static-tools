import "@fontsource/manrope/400.css";
import "@fontsource/manrope/600.css";
import "@fontsource/manrope/700.css";
import "@fontsource/syne/700.css";
import { cleanAiOutput, type CleanMode } from "./lib/aiCleaner";
import { formatCount, getUiMessages } from "./lib/uiMessages";
import "./styles/main.css";

const ui = getUiMessages();

const input = document.querySelector<HTMLTextAreaElement>("#input");
const outputPanel = document.querySelector<HTMLElement>("#output-panel");
const outputPlain = document.querySelector<HTMLElement>("#output-plain");
const outputHtml = document.querySelector<HTMLElement>("#output-html");
const meta = document.querySelector<HTMLElement>("#meta");
const cleanButton = document.querySelector<HTMLButtonElement>("#clean");
const copyButton = document.querySelector<HTMLButtonElement>("#copy");
const clearButton = document.querySelector<HTMLButtonElement>("#clear");
const modeInputs = document.querySelectorAll<HTMLInputElement>('input[name="mode"]');

let lastStatusMessage = "";
let lastCopyText = "";
let copyLabelTimeoutId: number | undefined;
let metaRestoreTimeoutId: number | undefined;
let copyGeneration = 0;
const COPY_LABEL = ui.copy;

function selectedMode(): CleanMode {
  const checked = document.querySelector<HTMLInputElement>('input[name="mode"]:checked');
  return checked?.value === "html" ? "html" : "plain";
}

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
  if (!input || !outputPanel || !outputPlain || !outputHtml || !meta || !copyButton) {
    return;
  }

  resetCopyChrome();

  const mode = selectedMode();
  const result = cleanAiOutput(input.value, { mode });
  // Copy from the cleaner string, never from DOM innerHTML (defense in depth).
  lastCopyText = result.text;

  if (mode === "html") {
    outputPlain.hidden = true;
    outputHtml.hidden = false;
    outputHtml.innerHTML = result.text;
  } else {
    outputHtml.hidden = true;
    outputPlain.hidden = false;
    outputPlain.textContent = result.text;
  }

  outputPanel.hidden = false;
  copyButton.disabled = result.text.length === 0;
  setStatus(
    result.removedInvisibleCount === 0
      ? ui.paste.aiOutputCleaner.noneRemoved
      : result.removedInvisibleCount === 1
        ? ui.paste.aiOutputCleaner.removedOne
        : formatCount(
            ui.paste.aiOutputCleaner.removedMany,
            result.removedInvisibleCount,
          ),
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
  if (!outputPlain || !outputHtml || !copyButton || !meta) {
    return;
  }

  const text = lastCopyText;
  if (!text) {
    return;
  }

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

cleanButton?.addEventListener("click", render);
input?.addEventListener("input", render);
copyButton?.addEventListener("click", copyResult);
clearButton?.addEventListener("click", () => {
  if (!input || !outputPanel || !meta || !copyButton || !outputPlain || !outputHtml) {
    return;
  }
  resetCopyChrome();
  input.value = "";
  lastCopyText = "";
  outputPlain.textContent = "";
  outputHtml.innerHTML = "";
  outputPanel.hidden = true;
  setStatus("");
  copyButton.disabled = true;
  input.focus();
});

function isPreviewAnchorEvent(event: Event): boolean {
  const target = event.target;
  return target instanceof Element && Boolean(target.closest("a"));
}

outputHtml?.addEventListener("click", (event) => {
  if (isPreviewAnchorEvent(event)) {
    event.preventDefault();
  }
});

outputHtml?.addEventListener("auxclick", (event) => {
  if (isPreviewAnchorEvent(event)) {
    event.preventDefault();
  }
});

outputHtml?.addEventListener("keydown", (event) => {
  if (
    (event.key === "Enter" || event.key === " ") &&
    isPreviewAnchorEvent(event)
  ) {
    event.preventDefault();
  }
});

for (const modeInput of modeInputs) {
  modeInput.addEventListener("change", () => {
    if (outputPanel && !outputPanel.hidden) {
      render();
    }
  });
}
