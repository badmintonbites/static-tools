import "@fontsource/manrope/400.css";
import "@fontsource/manrope/600.css";
import "@fontsource/manrope/700.css";
import "@fontsource/syne/700.css";
import {
  extractAndFixJson,
  type JsonExtractMode,
} from "./lib/aiJsonFixer";
import { getUiMessages } from "./lib/uiMessages";
import "./styles/main.css";

const ui = getUiMessages();

const input = document.querySelector<HTMLTextAreaElement>("#input");
const outputPanel = document.querySelector<HTMLElement>("#output-panel");
const output = document.querySelector<HTMLElement>("#output");
const meta = document.querySelector<HTMLElement>("#meta");
const clearButton = document.querySelector<HTMLButtonElement>("#clear");
const copyButton = document.querySelector<HTMLButtonElement>("#copy");
const prettyCheckbox = document.querySelector<HTMLInputElement>("#pretty");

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

function selectedMode(): JsonExtractMode {
  const checked = document.querySelector<HTMLInputElement>(
    'input[name="mode"]:checked',
  );
  if (checked?.value === "all-fences") {
    return "all-fences";
  }
  if (checked?.value === "whole") {
    return "whole";
  }
  return "first";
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
  const mode = selectedMode();
  const pretty = prettyCheckbox?.checked !== false;
  const result = extractAndFixJson(input.value, { mode, pretty });
  lastCopyText = result.text;
  output.textContent = result.text;
  outputPanel.hidden = false;
  copyButton.disabled = result.text.length === 0;

  if (input.value.trim().length === 0) {
    setStatus(ui.paste.aiJsonFixer.empty!);
    return;
  }

  if (result.source === "none" || result.text.length === 0) {
    setStatus(ui.paste.aiJsonFixer.noJson);
    return;
  }

  const parts: string[] = [];
  if (result.valid && result.fixNotes.length > 0) {
    parts.push("Fixed & valid");
  } else if (result.valid) {
    parts.push("Valid");
  } else {
    parts.push(`Invalid${result.error ? `: ${result.error}` : ""}`);
  }

  if (result.fenceCount > 0) {
    if (result.usedFenceCount < result.fenceCount) {
      parts.push(
        `${result.usedFenceCount} of ${result.fenceCount} fences`,
      );
    } else {
      parts.push(
        `${result.fenceCount} fence${result.fenceCount === 1 ? "" : "s"}`,
      );
    }
  } else if (result.source === "scan") {
    parts.push("scanned from paste");
  } else if (result.source === "whole") {
    parts.push("whole paste");
  }

  if (result.fixNotes.length > 0) {
    parts.push(result.fixNotes.join("; "));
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
    'input[name="mode"][value="first"]',
  )!.checked = true;
  if (prettyCheckbox) {
    prettyCheckbox.checked = true;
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
document.querySelectorAll('input[name="mode"]').forEach((el) => {
  el.addEventListener("change", render);
});
prettyCheckbox?.addEventListener("change", render);
clearButton?.addEventListener("click", clearAll);
copyButton?.addEventListener("click", copyResult);

render();
