import "@fontsource/manrope/400.css";
import "@fontsource/manrope/600.css";
import "@fontsource/manrope/700.css";
import "@fontsource/syne/700.css";
import { dedupeAndSort, type SortMode } from "./lib/listText";
import { formatSoftPaste, getUiMessages } from "./lib/uiMessages";
import "./styles/main.css";

const ui = getUiMessages();

const inputA = document.querySelector<HTMLTextAreaElement>("#input-a");
const inputB = document.querySelector<HTMLTextAreaElement>("#input-b");
const outputPanel = document.querySelector<HTMLElement>("#output-panel");
const output = document.querySelector<HTMLElement>("#output");
const meta = document.querySelector<HTMLElement>("#meta");
const clearButton = document.querySelector<HTMLButtonElement>("#clear");
const copyButton = document.querySelector<HTMLButtonElement>("#copy");
const caseInsensitive = document.querySelector<HTMLInputElement>("#case-insensitive");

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

function selectedSort(): SortMode {
  const checked = document.querySelector<HTMLInputElement>(
    'input[name="sort"]:checked',
  );
  const value = checked?.value;
  if (
    value === "alpha" ||
    value === "alpha-desc" ||
    value === "length" ||
    value === "length-desc"
  ) {
    return value;
  }
  return "none";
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
  if (!inputA || !inputB || !outputPanel || !output || !copyButton) {
    return;
  }
  resetCopyChrome();
  const result = dedupeAndSort([inputA.value, inputB.value], {
    caseInsensitive: caseInsensitive?.checked === true,
    sort: selectedSort(),
  });
  lastCopyText = result.text;
  output.textContent = result.text;
  outputPanel.hidden = false;
  copyButton.disabled = result.text.length === 0;
  if (result.lineCount === 0 && result.removedBlanks === 0 && result.removedDuplicates === 0) {
    setStatus(ui.text!.dedupe.empty);
    return;
  }
  const parts = [
    `${result.lineCount} line${result.lineCount === 1 ? "" : "s"}`,
  ];
  if (result.removedDuplicates > 0) {
    parts.push(
      `${result.removedDuplicates} duplicate${result.removedDuplicates === 1 ? "" : "s"} removed`,
    );
  }
  if (result.removedBlanks > 0) {
    parts.push(
      `${result.removedBlanks} blank${result.removedBlanks === 1 ? "" : "s"} removed`,
    );
  }
  if (result.warning) {
    parts.push(result.warning);
  }
  setStatus(parts.join(" · "));
}

function clearAll(): void {
  resetCopyChrome();
  if (inputA) {
    inputA.value = "";
  }
  if (inputB) {
    inputB.value = "";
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
  if (caseInsensitive) {
    caseInsensitive.checked = false;
  }
  document.querySelector<HTMLInputElement>(
    'input[name="sort"][value="alpha"]',
  )!.checked = true;
  setStatus("");
  inputA?.focus();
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

inputA?.addEventListener("input", render);
inputB?.addEventListener("input", render);
caseInsensitive?.addEventListener("change", render);
document.querySelectorAll('input[name="sort"]').forEach((el) => {
  el.addEventListener("change", render);
});
clearButton?.addEventListener("click", clearAll);
copyButton?.addEventListener("click", copyResult);
