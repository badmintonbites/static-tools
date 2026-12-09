import "@fontsource/manrope/400.css";
import "@fontsource/manrope/600.css";
import "@fontsource/manrope/700.css";
import "@fontsource/syne/700.css";
import { wrapEveryLine } from "./lib/listText";
import { formatSoftPaste, getUiMessages } from "./lib/uiMessages";
import "./styles/main.css";

const ui = getUiMessages();

const input = document.querySelector<HTMLTextAreaElement>("#input");
const prefixInput = document.querySelector<HTMLInputElement>("#prefix");
const suffixInput = document.querySelector<HTMLInputElement>("#suffix");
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

const PRESETS: Record<string, { prefix: string; suffix: string }> = {
  quotes: { prefix: '"', suffix: '"' },
  single: { prefix: "'", suffix: "'" },
  li: { prefix: "<li>", suffix: "</li>" },
  path: { prefix: "/", suffix: "" },
};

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
    copyButton.textContent = COPY_LABEL;
  }
}

function render(): void {
  if (!input || !outputPanel || !output || !copyButton) {
    return;
  }
  resetCopyChrome();
  const result = wrapEveryLine(input.value, {
    prefix: prefixInput?.value ?? "",
    suffix: suffixInput?.value ?? "",
  });
  lastCopyText = result.text;
  output.textContent = result.text;
  outputPanel.hidden = false;
  copyButton.disabled = result.text.length === 0;
  if (result.lineCount === 0) {
    setStatus(ui.text!.lineWrap.empty);
  } else {
    const parts = [
      `${result.lineCount} line${result.lineCount === 1 ? "" : "s"} wrapped`,
    ];
    if (result.warning) {
      parts.push(result.warning);
    }
    setStatus(parts.join(" · "));
  }
}

function applyPreset(name: string): void {
  const preset = PRESETS[name];
  if (!preset || !prefixInput || !suffixInput) {
    return;
  }
  prefixInput.value = preset.prefix;
  suffixInput.value = preset.suffix;
  render();
}

function clearAll(): void {
  resetCopyChrome();
  if (input) {
    input.value = "";
  }
  if (prefixInput) {
    prefixInput.value = "";
  }
  if (suffixInput) {
    suffixInput.value = "";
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
prefixInput?.addEventListener("input", render);
suffixInput?.addEventListener("input", render);
document.querySelectorAll<HTMLButtonElement>("[data-preset]").forEach((btn) => {
  btn.addEventListener("click", () => {
    const name = btn.dataset.preset;
    if (name) {
      applyPreset(name);
    }
  });
});
clearButton?.addEventListener("click", clearAll);
copyButton?.addEventListener("click", copyResult);
