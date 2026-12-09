import "@fontsource/manrope/400.css";
import "@fontsource/manrope/600.css";
import "@fontsource/manrope/700.css";
import "@fontsource/syne/700.css";
import {
  packageSocialPost,
  type SocialPreset,
  isSoftPaste,
} from "./lib/socialPostPackager";
import { formatSoftPaste, getUiMessages } from "./lib/uiMessages";
import "./styles/main.css";

const ui = getUiMessages();

const input = document.querySelector<HTMLTextAreaElement>("#input");
const outputPanel = document.querySelector<HTMLElement>("#output-panel");
const output = document.querySelector<HTMLElement>("#output");
const meta = document.querySelector<HTMLElement>("#meta");
const clearButton = document.querySelector<HTMLButtonElement>("#clear");
const copyButton = document.querySelector<HTMLButtonElement>("#copy");
const keepUrlsCheckbox = document.querySelector<HTMLInputElement>("#keep-urls");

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

function selectedPreset(): SocialPreset {
  const checked = document.querySelector<HTMLInputElement>(
    'input[name="preset"]:checked',
  );
  if (checked?.value === "x") {
    return "x";
  }
  return "linkedin";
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
  const preset = selectedPreset();
  const keepUrls = keepUrlsCheckbox?.checked === true;
  const result = packageSocialPost(input.value, { preset, keepUrls });
  lastCopyText = result.text;
  output.textContent = result.text;
  outputPanel.hidden = false;
  copyButton.disabled = result.text.length === 0;

  if (input.value.trim().length === 0) {
    setStatus(ui.socialPost!.empty);
    return;
  }

  const presetLabel = result.preset === "x" ? "X" : "LinkedIn";
  const parts = [
    `${result.chars.toLocaleString()} / ${result.limit.toLocaleString()} ${presetLabel}`,
  ];
  if (result.overBy > 0) {
    parts.push(`Over limit by ${result.overBy.toLocaleString()}`);
  }
  if (result.warning) {
    parts.push(result.warning);
  }
  const warning = isSoftPaste(input.value.length)
    ? formatSoftPaste(ui.softPaste, input.value.length)
    : undefined;
  setStatus(warning ? `${parts.join(" · ")} · ${warning}` : parts.join(" · "));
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
    'input[name="preset"][value="linkedin"]',
  )!.checked = true;
  if (keepUrlsCheckbox) {
    keepUrlsCheckbox.checked = false;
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
document.querySelectorAll('input[name="preset"]').forEach((el) => {
  el.addEventListener("change", render);
});
keepUrlsCheckbox?.addEventListener("change", render);
clearButton?.addEventListener("click", clearAll);
copyButton?.addEventListener("click", copyResult);

render();
