import "@fontsource/manrope/400.css";
import "@fontsource/manrope/600.css";
import "@fontsource/manrope/700.css";
import "@fontsource/syne/700.css";
import {
  decodeCsvBytes,
  sanitizeCsv,
  type SanitizeCsvResult,
} from "./lib/csvSanitizer";
import { formatSoftPaste, getUiMessages } from "./lib/uiMessages";
import "./styles/main.css";

const ui = getUiMessages();

const input = document.querySelector<HTMLTextAreaElement>("#input");
const fileInput = document.querySelector<HTMLInputElement>("#file");
const fileName = document.querySelector<HTMLElement>("#file-name");
const outputPanel = document.querySelector<HTMLElement>("#output-panel");
const output = document.querySelector<HTMLElement>("#output");
const meta = document.querySelector<HTMLElement>("#meta");
const sanitizeButton = document.querySelector<HTMLButtonElement>("#sanitize");
const copyButton = document.querySelector<HTMLButtonElement>("#copy");
const downloadButton = document.querySelector<HTMLButtonElement>("#download");
const clearButton = document.querySelector<HTMLButtonElement>("#clear");

let lastStatusMessage = "";
let lastResultText = "";
let copyLabelTimeoutId: number | undefined;
let metaRestoreTimeoutId: number | undefined;
let copyGeneration = 0;
const COPY_LABEL = ui.copy;

const REJECTED_EXTENSIONS = /\.(xlsx|xls|xlsm|xlsb)$/i;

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

function formatMeta(result: SanitizeCsvResult): string {
  const { meta: m } = result;
  const delim = m.delimiter === "\t" ? "tab" : m.delimiter;
  const parts = [
    `encoding ${m.encoding}`,
    `delimiter ${delim}`,
    `rows ${m.rowsIn}→${m.rowsOut}`,
  ];
  if (m.duplicatesRemoved > 0) {
    parts.push(`${m.duplicatesRemoved} duplicate${m.duplicatesRemoved === 1 ? "" : "s"} removed`);
  }
  if (m.datesNormalized > 0) {
    parts.push(`${m.datesNormalized} date${m.datesNormalized === 1 ? "" : "s"} normalized`);
  }
  if (m.datesLeftAmbiguous > 0) {
    parts.push(
      `${m.datesLeftAmbiguous} date column${m.datesLeftAmbiguous === 1 ? "" : "s"} left unchanged (ambiguous MDY/DMY)`,
    );
  }
  if (m.cellsTrimmed > 0) {
    parts.push(`${m.cellsTrimmed} cell${m.cellsTrimmed === 1 ? "" : "s"} trimmed`);
  }
  if (m.quotesFixed > 0) {
    parts.push(`${m.quotesFixed} quote${m.quotesFixed === 1 ? "" : "s"} fixed`);
  }
  return parts.join(" · ");
}

function applyResult(result: SanitizeCsvResult): void {
  if (!outputPanel || !output || !copyButton || !downloadButton) {
    return;
  }
  resetCopyChrome();
  lastResultText = result.text;
  output.textContent = result.text;
  outputPanel.hidden = false;
  const empty = result.text.length === 0;
  copyButton.disabled = empty;
  downloadButton.disabled = empty;
  setStatus(empty ? ui.text!.csv.none : formatMeta(result));
}

function renderFromText(raw: string): void {
  applyResult(sanitizeCsv(raw));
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
  if (!copyButton || !meta) {
    return;
  }
  const clipboard = navigator.clipboard;
  if (!clipboard || typeof clipboard.writeText !== "function") {
    showCopyFailure();
    return;
  }
  const generation = copyGeneration;
  try {
    void clipboard.writeText(lastResultText).then(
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

function downloadResult(): void {
  if (!lastResultText) {
    return;
  }
  // UTF-8 BOM helps Excel recognize encoding.
  const bom = "\uFEFF";
  const blob = new Blob([bom + lastResultText], {
    type: "text/csv;charset=utf-8",
  });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = "sanitized.csv";
  anchor.click();
  URL.revokeObjectURL(url);
}

function clearAll(): void {
  if (
    !input ||
    !outputPanel ||
    !meta ||
    !copyButton ||
    !downloadButton ||
    !output
  ) {
    return;
  }
  resetCopyChrome();
  input.value = "";
  output.textContent = "";
  lastResultText = "";
  outputPanel.hidden = true;
  setStatus("");
  copyButton.disabled = true;
  downloadButton.disabled = true;
  if (fileInput) {
    fileInput.value = "";
  }
  if (fileName) {
    fileName.textContent = "";
  }
  input.focus();
}

sanitizeButton?.addEventListener("click", () => {
  if (!input) {
    return;
  }
  renderFromText(input.value);
});

input?.addEventListener("input", () => {
  if (!input) {
    return;
  }
  renderFromText(input.value);
});

copyButton?.addEventListener("click", copyResult);
downloadButton?.addEventListener("click", downloadResult);
clearButton?.addEventListener("click", clearAll);

fileInput?.addEventListener("change", () => {
  const file = fileInput.files?.[0];
  if (!file) {
    return;
  }
  if (REJECTED_EXTENSIONS.test(file.name)) {
    setStatus(
      "Excel workbooks (.xlsx/.xls) are not supported. Export as CSV/TSV/TXT and try again.",
    );
    fileInput.value = "";
    if (fileName) {
      fileName.textContent = "";
    }
    return;
  }
  if (fileName) {
    fileName.textContent = file.name;
  }
  const reader = new FileReader();
  reader.onload = () => {
    const buffer = reader.result;
    if (!(buffer instanceof ArrayBuffer)) {
      setStatus(ui.text!.csv.readFailed);
      return;
    }
    const bytes = new Uint8Array(buffer);
    const decoded = decodeCsvBytes(bytes);
    if (input) {
      input.value = decoded.text;
    }
    applyResult(sanitizeCsv(bytes));
  };
  reader.onerror = () => {
    setStatus(ui.text!.csv.readFailed);
  };
  reader.readAsArrayBuffer(file);
});
