import "@fontsource/manrope/400.css";
import "@fontsource/manrope/600.css";
import "@fontsource/manrope/700.css";
import "@fontsource/syne/700.css";
import {
  packageEmailReply,
  SOFT_CHAR_COUNT,
  type EmailPreset,
} from "./lib/emailReplyPackager";
import { formatSoftPaste, getUiMessages } from "./lib/uiMessages";
import "./styles/main.css";

const ui = getUiMessages();
const input = document.querySelector<HTMLTextAreaElement>("#input");
const subjectInput = document.querySelector<HTMLInputElement>("#subject");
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

function selectedPreset(): EmailPreset {
  const checked = document.querySelector<HTMLInputElement>(
    'input[name="preset"]:checked',
  );
  return checked?.value === "reply" ? "reply" : "body";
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
  const result = packageEmailReply(input.value, {
    preset: selectedPreset(),
    keepUrls: keepUrlsCheckbox?.checked === true,
    subject: subjectInput?.value ?? "",
  });
  lastCopyText = result.text;
  output.textContent = result.text;
  outputPanel.hidden = false;
  copyButton.disabled = result.text.length === 0;
  const warning = softWarn(input.value.length);

  if (input.value.trim().length === 0) {
    setStatus(ui.emailReply.empty);
    return;
  }

  const parts = [
    ui.emailReply.chars.replaceAll("{n}", result.chars.toLocaleString()),
  ];
  if (result.subjectChars > 0) {
    parts.push(
      ui.emailReply.subject.replaceAll("{n}", String(result.subjectChars)),
    );
  }
  if (result.overSubjectBy > 0) {
    parts.push(
      ui.emailReply.subjectOver.replaceAll(
        "{n}",
        String(result.overSubjectBy),
      ),
    );
  }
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
  if (subjectInput) {
    subjectInput.value = "";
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
    'input[name="preset"][value="body"]',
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
subjectInput?.addEventListener("input", render);
document.querySelectorAll('input[name="preset"]').forEach((el) => {
  el.addEventListener("change", render);
});
keepUrlsCheckbox?.addEventListener("change", render);
clearButton?.addEventListener("click", clearAll);
copyButton?.addEventListener("click", copyResult);
render();
