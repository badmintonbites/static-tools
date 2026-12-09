import "@fontsource/manrope/400.css";
import "@fontsource/manrope/600.css";
import "@fontsource/manrope/700.css";
import "@fontsource/syne/700.css";
import {
  extractAiTables,
  SOFT_CHAR_COUNT,
  type TableExtractMode,
} from "./lib/aiTableCsv";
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

function selectedMode(): TableExtractMode {
  const checked = document.querySelector<HTMLInputElement>(
    'input[name="mode"]:checked',
  );
  return checked?.value === "all" ? "all" : "first";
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
  if (!input || !outputPanel || !output || !copyButton) {
    return;
  }
  resetCopyChrome();
  const result = extractAiTables(input.value, { mode: selectedMode() });
  lastCopyText = result.text;
  output.textContent = result.text;
  outputPanel.hidden = false;
  copyButton.disabled = result.text.length === 0;
  const warning = softWarn(input.value.length);

  if (input.value.trim().length === 0) {
    setStatus(ui.aiTableCsv.empty);
    return;
  }
  if (result.source === "none") {
    setStatus(
      warning ? `${ui.aiTableCsv.noTable} · ${warning}` : ui.aiTableCsv.noTable,
    );
    return;
  }

  const parts: string[] = [`${result.rows}×${result.cols}`];
  if (result.usedCount < result.tableCount) {
    parts.push(
      ui.aiTableCsv.ofTables
        .replaceAll("{used}", String(result.usedCount))
        .replaceAll("{total}", String(result.tableCount)),
    );
  } else if (result.tableCount === 1) {
    parts.push(ui.aiTableCsv.tableOne);
  } else {
    parts.push(
      ui.aiTableCsv.tableMany.replaceAll("{n}", String(result.tableCount)),
    );
  }
  parts.push(
    result.source === "fence"
      ? ui.aiTableCsv.fromFence
      : ui.aiTableCsv.fromGfm,
  );
  if (warning) {
    parts.push(warning);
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

input?.addEventListener("input", render);
document.querySelectorAll('input[name="mode"]').forEach((el) => {
  el.addEventListener("change", render);
});
clearButton?.addEventListener("click", clearAll);
copyButton?.addEventListener("click", copyResult);
render();
