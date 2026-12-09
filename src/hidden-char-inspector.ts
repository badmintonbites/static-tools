import "@fontsource/manrope/400.css";
import "@fontsource/manrope/600.css";
import "@fontsource/manrope/700.css";
import "@fontsource/syne/700.css";
import { inspectHiddenChars } from "./lib/hiddenCharInspector";
import { getUiMessages } from "./lib/uiMessages";
import "./styles/main.css";

const ui = getUiMessages();

const input = document.querySelector<HTMLTextAreaElement>("#input");
const preview = document.querySelector<HTMLElement>("#preview");
const meta = document.querySelector<HTMLElement>("#meta");
const inventoryPanel = document.querySelector<HTMLElement>("#inventory-panel");
const inventoryBody = document.querySelector<HTMLElement>("#inventory-body");
const clearButton = document.querySelector<HTMLButtonElement>("#clear");
const copyReportButton =
  document.querySelector<HTMLButtonElement>("#copy-report");
const stripCopyButton = document.querySelector<HTMLButtonElement>("#strip-copy");

let lastCleanedText = "";
let lastReportText = "";
let lastStatusMessage = "";
let copyReportLabelTimeoutId: number | undefined;
let stripCopyLabelTimeoutId: number | undefined;
let metaRestoreTimeoutId: number | undefined;
let copyGeneration = 0;

const COPY_REPORT_LABEL = "Copy Report";
const STRIP_COPY_LABEL = "Strip & Copy";

function setStatus(message: string): void {
  lastStatusMessage = message;
  if (meta) {
    meta.textContent = message;
  }
}

function resetCopyChrome(): void {
  copyGeneration += 1;
  window.clearTimeout(copyReportLabelTimeoutId);
  window.clearTimeout(stripCopyLabelTimeoutId);
  window.clearTimeout(metaRestoreTimeoutId);
  if (copyReportButton) {
    copyReportButton.textContent = COPY_REPORT_LABEL;
  }
  if (stripCopyButton) {
    stripCopyButton.textContent = STRIP_COPY_LABEL;
  }
}

function renderInventory(
  inventory: ReturnType<typeof inspectHiddenChars>["inventory"],
): void {
  if (!inventoryBody || !inventoryPanel) {
    return;
  }
  inventoryBody.replaceChildren();
  if (inventory.length === 0) {
    inventoryPanel.hidden = true;
    return;
  }
  inventoryPanel.hidden = false;
  for (const row of inventory) {
    const tr = document.createElement("tr");
    const code = document.createElement("td");
    code.textContent = row.hex;
    const name = document.createElement("td");
    name.textContent = `${row.name} (${row.shortLabel})`;
    const count = document.createElement("td");
    count.textContent = String(row.count);
    const strip = document.createElement("td");
    strip.textContent = row.stripSafe ? "Yes" : "Keep";
    tr.append(code, name, count, strip);
    inventoryBody.append(tr);
  }
}

function render(): void {
  if (
    !input ||
    !preview ||
    !copyReportButton ||
    !stripCopyButton ||
    !inventoryPanel
  ) {
    return;
  }

  resetCopyChrome();

  const result = inspectHiddenChars(input.value);
  lastCleanedText = result.cleanedText;
  lastReportText = result.reportText;
  preview.innerHTML = result.annotatedHtml;
  renderInventory(result.inventory);

  const hasInput = input.value.length > 0;
  copyReportButton.disabled = !hasInput;
  stripCopyButton.disabled = !hasInput || result.cleanedText.length === 0;

  if (!hasInput) {
    setStatus(ui.paste.hiddenCharInspector.empty!);
    return;
  }

  if (result.totalCount === 0) {
    setStatus(ui.paste.hiddenCharInspector.none);
    return;
  }

  const parts = [
    `${result.totalCount} hidden/special char${
      result.totalCount === 1 ? "" : "s"
    }`,
    `${result.inventory.length} unique`,
  ];
  if (result.stripSafeCount > 0) {
    parts.push(`${result.stripSafeCount} safe to strip`);
  }
  const keep = result.totalCount - result.stripSafeCount;
  if (keep > 0) {
    parts.push(`${keep} kept (joiner/format)`);
  }
  setStatus(parts.join(" · "));
}

function clearAll(): void {
  resetCopyChrome();
  if (input) {
    input.value = "";
  }
  lastCleanedText = "";
  lastReportText = "";
  if (preview) {
    preview.innerHTML = "";
  }
  if (inventoryBody) {
    inventoryBody.replaceChildren();
  }
  if (inventoryPanel) {
    inventoryPanel.hidden = true;
  }
  if (copyReportButton) {
    copyReportButton.disabled = true;
  }
  if (stripCopyButton) {
    stripCopyButton.disabled = true;
  }
  setStatus("");
  input?.focus();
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

function showCopyFailure(button: HTMLButtonElement, label: string): void {
  if (!meta) {
    return;
  }
  button.textContent = ui.copyFailed;
  meta.textContent = ui.clipboardDenied;
  const isReport = button === copyReportButton;
  if (isReport) {
    window.clearTimeout(copyReportLabelTimeoutId);
    copyReportLabelTimeoutId = window.setTimeout(() => {
      button.textContent = label;
    }, 2000);
  } else {
    window.clearTimeout(stripCopyLabelTimeoutId);
    stripCopyLabelTimeoutId = window.setTimeout(() => {
      button.textContent = label;
    }, 2000);
  }
  restoreMetaSoon(2000);
}

function copyText(
  text: string,
  button: HTMLButtonElement,
  label: string,
  successLabel: string,
): void {
  if (!text) {
    return;
  }
  const clipboard = navigator.clipboard;
  if (!clipboard || typeof clipboard.writeText !== "function") {
    showCopyFailure(button, label);
    return;
  }
  const generation = ++copyGeneration;
  void clipboard.writeText(text).then(
    () => {
      if (generation !== copyGeneration) {
        return;
      }
      button.textContent = successLabel;
      const timeoutId = window.setTimeout(() => {
        button.textContent = label;
      }, 1200);
      if (button === copyReportButton) {
        window.clearTimeout(copyReportLabelTimeoutId);
        copyReportLabelTimeoutId = timeoutId;
      } else {
        window.clearTimeout(stripCopyLabelTimeoutId);
        stripCopyLabelTimeoutId = timeoutId;
      }
    },
    () => {
      if (generation !== copyGeneration) {
        return;
      }
      showCopyFailure(button, label);
    },
  );
}

function copyReport(): void {
  render();
  if (!copyReportButton || !lastReportText) {
    return;
  }
  copyText(lastReportText, copyReportButton, COPY_REPORT_LABEL, ui.copied);
}

function stripAndCopy(): void {
  render();
  if (!stripCopyButton || !lastCleanedText) {
    return;
  }
  copyText(lastCleanedText, stripCopyButton, STRIP_COPY_LABEL, ui.copied);
}

input?.addEventListener("input", render);
clearButton?.addEventListener("click", clearAll);
copyReportButton?.addEventListener("click", copyReport);
stripCopyButton?.addEventListener("click", stripAndCopy);

render();
