import "@fontsource/manrope/400.css";
import "@fontsource/manrope/600.css";
import "@fontsource/manrope/700.css";
import "@fontsource/syne/700.css";
import {
  cleanForRichPaste,
  type RichTextOptions,
} from "./lib/richTextCleaner";
import { getUiMessages } from "./lib/uiMessages";
import "./styles/main.css";

const ui = getUiMessages();

const input = document.querySelector<HTMLTextAreaElement>("#input");
const preview = document.querySelector<HTMLElement>("#preview");
const meta = document.querySelector<HTMLElement>("#meta");
const clearButton = document.querySelector<HTMLButtonElement>("#clear");
const copyDocsButton = document.querySelector<HTMLButtonElement>("#copy-docs");
const copyHtmlButton = document.querySelector<HTMLButtonElement>("#copy-html");
const stripEmojis = document.querySelector<HTMLInputElement>("#strip-emojis");
const straightQuotes =
  document.querySelector<HTMLInputElement>("#straight-quotes");
const removeDividers =
  document.querySelector<HTMLInputElement>("#remove-dividers");
const flattenLists = document.querySelector<HTMLInputElement>("#flatten-lists");

let lastHtml = "";
let lastPlain = "";
let lastStatusMessage = "";
let copyDocsLabelTimeoutId: number | undefined;
let copyHtmlLabelTimeoutId: number | undefined;
let metaRestoreTimeoutId: number | undefined;
let copyGeneration = 0;

const COPY_DOCS_LABEL = "Copy for Docs / Word";
const COPY_HTML_LABEL = "Copy Clean HTML";

function selectedOptions(): RichTextOptions {
  return {
    stripEmojis: stripEmojis?.checked === true,
    straightQuotes: straightQuotes?.checked === true,
    removeDividers: removeDividers?.checked === true,
    flattenLists: flattenLists?.checked === true,
  };
}

function setStatus(message: string): void {
  lastStatusMessage = message;
  if (meta) {
    meta.textContent = message;
  }
}

function resetCopyChrome(): void {
  copyGeneration += 1;
  window.clearTimeout(copyDocsLabelTimeoutId);
  window.clearTimeout(copyHtmlLabelTimeoutId);
  window.clearTimeout(metaRestoreTimeoutId);
  if (copyDocsButton) {
    copyDocsButton.textContent = COPY_DOCS_LABEL;
  }
  if (copyHtmlButton) {
    copyHtmlButton.textContent = COPY_HTML_LABEL;
  }
}

function statusFromMeta(
  metaCounts: ReturnType<typeof cleanForRichPaste>["meta"],
  emptyInput: boolean,
): string {
  if (emptyInput) {
    return "Paste Markdown or AI text to preview clean rich text.";
  }
  const parts: string[] = ["Ready to copy"];
  if (metaCounts.removedInvisibleCount > 0) {
    parts.push(
      `${metaCounts.removedInvisibleCount} invisible char${
        metaCounts.removedInvisibleCount === 1 ? "" : "s"
      }`,
    );
  }
  if (metaCounts.removedEmojiCount > 0) {
    parts.push(
      `${metaCounts.removedEmojiCount} emoji${
        metaCounts.removedEmojiCount === 1 ? "" : "s"
      }`,
    );
  }
  if (metaCounts.straightenedQuoteCount > 0) {
    parts.push(`${metaCounts.straightenedQuoteCount} quote marks`);
  }
  if (metaCounts.removedDividerCount > 0) {
    parts.push(
      `${metaCounts.removedDividerCount} divider${
        metaCounts.removedDividerCount === 1 ? "" : "s"
      }`,
    );
  }
  if (metaCounts.flattenedListCount > 0) {
    parts.push("lists flattened");
  }
  return parts.join(" · ");
}

function render(): void {
  if (!input || !preview || !copyDocsButton || !copyHtmlButton) {
    return;
  }

  resetCopyChrome();

  const result = cleanForRichPaste(input.value, selectedOptions());
  lastHtml = result.html;
  lastPlain = result.plain;
  // Preview from the cleaner string; copy always uses lastHtml / lastPlain.
  preview.innerHTML = result.html;

  const hasContent = result.html.length > 0 || result.plain.length > 0;
  copyDocsButton.disabled = !hasContent;
  copyHtmlButton.disabled = !hasContent;
  setStatus(statusFromMeta(result.meta, input.value.trim().length === 0));
}

function clearAll(): void {
  resetCopyChrome();
  if (input) {
    input.value = "";
  }
  if (stripEmojis) {
    stripEmojis.checked = false;
  }
  if (straightQuotes) {
    straightQuotes.checked = false;
  }
  if (removeDividers) {
    removeDividers.checked = false;
  }
  if (flattenLists) {
    flattenLists.checked = false;
  }
  lastHtml = "";
  lastPlain = "";
  if (preview) {
    preview.innerHTML = "";
  }
  if (copyDocsButton) {
    copyDocsButton.disabled = true;
  }
  if (copyHtmlButton) {
    copyHtmlButton.disabled = true;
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
  meta.textContent = ui.paste.aiToDocs.clipboardDenied;
  const timeoutSetter =
    button === copyDocsButton
      ? (id: number) => {
          copyDocsLabelTimeoutId = id;
        }
      : (id: number) => {
          copyHtmlLabelTimeoutId = id;
        };
  const clearExisting =
    button === copyDocsButton
      ? () => window.clearTimeout(copyDocsLabelTimeoutId)
      : () => window.clearTimeout(copyHtmlLabelTimeoutId);
  clearExisting();
  timeoutSetter(
    window.setTimeout(() => {
      button.textContent = label;
    }, 2000),
  );
  restoreMetaSoon(2000);
}

async function writeRichClipboard(html: string, plain: string): Promise<void> {
  const clipboard = navigator.clipboard;
  if (!clipboard) {
    throw new Error("clipboard unavailable");
  }

  if (typeof ClipboardItem === "function" && typeof clipboard.write === "function") {
    const htmlBlob = new Blob([html], { type: "text/html" });
    const plainBlob = new Blob([plain], { type: "text/plain" });
    await clipboard.write([
      new ClipboardItem({
        "text/html": htmlBlob,
        "text/plain": plainBlob,
      }),
    ]);
    return;
  }

  if (typeof clipboard.writeText === "function") {
    await clipboard.writeText(plain);
    return;
  }

  throw new Error("clipboard write unsupported");
}

function copyForDocs(): void {
  render();
  if (!lastHtml && !lastPlain) {
    return;
  }
  if (!copyDocsButton) {
    return;
  }

  const generation = ++copyGeneration;
  void writeRichClipboard(lastHtml, lastPlain).then(
    () => {
      if (generation !== copyGeneration) {
        return;
      }
      copyDocsButton.textContent = ui.copied;
      window.clearTimeout(copyDocsLabelTimeoutId);
      copyDocsLabelTimeoutId = window.setTimeout(() => {
        copyDocsButton.textContent = COPY_DOCS_LABEL;
      }, 1200);
    },
    () => {
      if (generation !== copyGeneration) {
        return;
      }
      showCopyFailure(copyDocsButton, COPY_DOCS_LABEL);
    },
  );
}

function copyCleanHtml(): void {
  render();
  if (!lastHtml) {
    return;
  }
  if (!copyHtmlButton) {
    return;
  }

  const clipboard = navigator.clipboard;
  if (!clipboard || typeof clipboard.writeText !== "function") {
    showCopyFailure(copyHtmlButton, COPY_HTML_LABEL);
    return;
  }

  const generation = ++copyGeneration;
  void clipboard.writeText(lastHtml).then(
    () => {
      if (generation !== copyGeneration) {
        return;
      }
      copyHtmlButton.textContent = ui.copied;
      window.clearTimeout(copyHtmlLabelTimeoutId);
      copyHtmlLabelTimeoutId = window.setTimeout(() => {
        copyHtmlButton.textContent = COPY_HTML_LABEL;
      }, 1200);
    },
    () => {
      if (generation !== copyGeneration) {
        return;
      }
      showCopyFailure(copyHtmlButton, COPY_HTML_LABEL);
    },
  );
}

function isPreviewAnchorEvent(event: Event): boolean {
  const target = event.target;
  return target instanceof Element && Boolean(target.closest("a"));
}

input?.addEventListener("input", render);
stripEmojis?.addEventListener("change", render);
straightQuotes?.addEventListener("change", render);
removeDividers?.addEventListener("change", render);
flattenLists?.addEventListener("change", render);
clearButton?.addEventListener("click", clearAll);
copyDocsButton?.addEventListener("click", copyForDocs);
copyHtmlButton?.addEventListener("click", copyCleanHtml);

preview?.addEventListener("click", (event) => {
  if (isPreviewAnchorEvent(event)) {
    event.preventDefault();
  }
});

preview?.addEventListener("auxclick", (event) => {
  if (isPreviewAnchorEvent(event)) {
    event.preventDefault();
  }
});

preview?.addEventListener("keydown", (event) => {
  if (
    (event.key === "Enter" || event.key === " ") &&
    isPreviewAnchorEvent(event)
  ) {
    event.preventDefault();
  }
});

render();
