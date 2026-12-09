import "@fontsource/manrope/400.css";
import "@fontsource/manrope/600.css";
import "@fontsource/manrope/700.css";
import "@fontsource/syne/700.css";
import {
  formatSubtitles,
  isRejectedMediaFilename,
  type FormatMode,
  type FormatResult,
} from "./lib/subtitleFormatter";
import { formatCount, getUiMessages } from "./lib/uiMessages";
import "./styles/main.css";

const ui = getUiMessages();

const input = document.querySelector<HTMLTextAreaElement>("#input");
const fileInput = document.querySelector<HTMLInputElement>("#file");
const fileName = document.querySelector<HTMLElement>("#file-name");
const outputPanel = document.querySelector<HTMLElement>("#output-panel");
const output = document.querySelector<HTMLElement>("#output");
const meta = document.querySelector<HTMLElement>("#meta");
const applyButton = document.querySelector<HTMLButtonElement>("#apply");
const copyButton = document.querySelector<HTMLButtonElement>("#copy");
const downloadButton = document.querySelector<HTMLButtonElement>("#download");
const clearButton = document.querySelector<HTMLButtonElement>("#clear");
const offsetInput = document.querySelector<HTMLInputElement>("#offset");
const wpmSelect = document.querySelector<HTMLSelectElement>("#wpm");
const offsetRow = document.querySelector<HTMLElement>("#offset-row");
const formatRow = document.querySelector<HTMLElement>("#format-row");
const wpmRow = document.querySelector<HTMLElement>("#wpm-row");

let lastStatusMessage = "";
let lastResultText = "";
let lastOutputFormat: "srt" | "vtt" | "txt" = "txt";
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

function selectedMode(): FormatMode {
  const checked = document.querySelector<HTMLInputElement>(
    'input[name="mode"]:checked',
  );
  return (checked?.value as FormatMode | undefined) ?? "strip";
}

function selectedTarget(): "srt" | "vtt" {
  const checked = document.querySelector<HTMLInputElement>(
    'input[name="target"]:checked',
  );
  return checked?.value === "vtt" ? "vtt" : "srt";
}

function syncOptionVisibility(): void {
  const mode = selectedMode();
  if (offsetRow) {
    offsetRow.hidden = mode !== "shift";
  }
  if (formatRow) {
    formatRow.hidden = mode !== "convert" && mode !== "time-transcript";
  }
  if (wpmRow) {
    wpmRow.hidden = mode !== "time-transcript";
  }
}

function formatMeta(result: FormatResult): string {
  const { meta: m } = result;
  const parts = [`${m.cueCount} cue${m.cueCount === 1 ? "" : "s"}`, m.mode];
  if (m.offsetMs !== undefined) {
    const sign = m.offsetMs >= 0 ? "+" : "";
    parts.push(`offset ${sign}${m.offsetMs}ms`);
  }
  if (m.wpm !== undefined) {
    parts.push(`${m.wpm} WPM`);
  }
  parts.push(m.outputFormat.toUpperCase());
  return parts.join(" · ");
}

function applyResult(result: FormatResult): void {
  if (!outputPanel || !output || !copyButton || !downloadButton) {
    return;
  }
  resetCopyChrome();
  if (result.error) {
    lastResultText = "";
    output.textContent = "";
    outputPanel.hidden = false;
    copyButton.disabled = true;
    downloadButton.disabled = true;
    setStatus(result.error);
    return;
  }
  lastResultText = result.text;
  lastOutputFormat = result.meta.outputFormat;
  output.textContent = result.text;
  outputPanel.hidden = false;
  const empty = result.text.length === 0;
  copyButton.disabled = empty;
  downloadButton.disabled = empty;
  setStatus(empty ? ui.media!.subtitle.empty : formatMeta(result));
}

function runApply(): void {
  if (!input) {
    return;
  }
  const mode = selectedMode();
  const wpm = Number(wpmSelect?.value || 160);
  applyResult(
    formatSubtitles(input.value, {
      mode,
      offset: offsetInput?.value,
      targetFormat: selectedTarget(),
      wpm,
    }),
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

function downloadExtension(): string {
  if (lastOutputFormat === "vtt") {
    return "vtt";
  }
  if (lastOutputFormat === "srt") {
    return "srt";
  }
  return "txt";
}

function downloadMime(): string {
  if (lastOutputFormat === "vtt") {
    return "text/vtt;charset=utf-8";
  }
  if (lastOutputFormat === "srt") {
    return "application/x-subrip;charset=utf-8";
  }
  return "text/plain;charset=utf-8";
}

function downloadResult(): void {
  if (!lastResultText) {
    return;
  }
  const blob = new Blob([lastResultText], { type: downloadMime() });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = `subtitles.${downloadExtension()}`;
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
  lastOutputFormat = "txt";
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

applyButton?.addEventListener("click", runApply);
input?.addEventListener("input", runApply);
copyButton?.addEventListener("click", copyResult);
downloadButton?.addEventListener("click", downloadResult);
clearButton?.addEventListener("click", clearAll);

document.querySelectorAll<HTMLInputElement>('input[name="mode"]').forEach((el) => {
  el.addEventListener("change", syncOptionVisibility);
});

fileInput?.addEventListener("change", () => {
  const file = fileInput.files?.[0];
  if (!file) {
    return;
  }
  if (isRejectedMediaFilename(file.name)) {
    setStatus(
      ui.media!.subtitle.noTranscript,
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
    const text = typeof reader.result === "string" ? reader.result : "";
    if (input) {
      input.value = text;
    }
    runApply();
  };
  reader.onerror = () => {
    setStatus(ui.media!.subtitle.readFailed);
  };
  reader.readAsText(file);
});

syncOptionVisibility();
