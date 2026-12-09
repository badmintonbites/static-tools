import "@fontsource/manrope/400.css";
import "@fontsource/manrope/600.css";
import "@fontsource/manrope/700.css";
import "@fontsource/syne/700.css";
import {
  countAllEncodings,
  countChars,
  createDefaultEncoders,
  type TokenEncoders,
} from "./lib/tokenCounter";
import {
  PRICING_AS_OF,
  buildCostSummary,
  estimateModelCosts,
  formatUsd,
  listModels,
  type CostRow,
} from "./lib/tokenPricing";
import { formatSoftPaste, getUiMessages } from "./lib/uiMessages";
import "./styles/main.css";

const ui = getUiMessages();

const input = document.querySelector<HTMLTextAreaElement>("#input");
const outputTokensInput =
  document.querySelector<HTMLInputElement>("#output-tokens");
const meta = document.querySelector<HTMLElement>("#meta");
const costPanel = document.querySelector<HTMLElement>("#cost-panel");
const costBody = document.querySelector<HTMLElement>("#cost-body");
const clearButton = document.querySelector<HTMLButtonElement>("#clear");
const copyButton = document.querySelector<HTMLButtonElement>("#copy-summary");
const out25 = document.querySelector<HTMLButtonElement>("#out-25");
const out50 = document.querySelector<HTMLButtonElement>("#out-50");
const out100 = document.querySelector<HTMLButtonElement>("#out-100");

let encoders: TokenEncoders | undefined;
let lastSummary = "";
let lastStatusMessage = "";
let lastInputTokensO200k = 0;
let copyLabelTimeoutId: number | undefined;
let metaRestoreTimeoutId: number | undefined;
let copyGeneration = 0;
let renderGeneration = 0;

const COPY_LABEL = ui.copy;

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

function readOutputTokens(): number {
  const raw = outputTokensInput?.value ?? "0";
  const parsed = Number(raw);
  if (!Number.isFinite(parsed) || parsed < 0) {
    return 0;
  }
  return Math.floor(parsed);
}

function setQuickEnabled(enabled: boolean): void {
  for (const button of [out25, out50, out100]) {
    if (button) {
      button.disabled = !enabled;
    }
  }
}

function renderRows(rows: CostRow[]): void {
  if (!costBody || !costPanel) {
    return;
  }
  costBody.replaceChildren();
  if (rows.length === 0) {
    costPanel.hidden = true;
    return;
  }
  costPanel.hidden = false;
  for (const row of rows) {
    const tr = document.createElement("tr");
    const cells = [
      row.model.provider,
      row.model.name,
      String(row.inputTokens),
      formatUsd(row.inputCostUsd),
      formatUsd(row.outputCostUsd),
      formatUsd(row.totalCostUsd),
      row.precision === "exact" ? "Exact" : "Estimate",
    ];
    for (const [index, value] of cells.entries()) {
      const td = document.createElement("td");
      td.textContent = value;
      if (index === 6) {
        td.className =
          row.precision === "exact"
            ? "cost-precision cost-precision--exact"
            : "cost-precision cost-precision--estimate";
      }
      tr.append(td);
    }
    costBody.append(tr);
  }
}

function render(): void {
  if (!input || !copyButton) {
    return;
  }

  resetCopyChrome();
  const generation = ++renderGeneration;

  if (!encoders) {
    setStatus(ui.tokenCost!.loading);
    copyButton.disabled = true;
    setQuickEnabled(false);
    return;
  }

  const text = input.value;
  const chars = countChars(text);
  const outputTokens = readOutputTokens();

  if (text.length === 0) {
    lastInputTokensO200k = 0;
    lastSummary = "";
    renderRows([]);
    copyButton.disabled = true;
    setQuickEnabled(false);
    setStatus(ui.tokenCost!.empty);
    return;
  }

  const counts = countAllEncodings(text, encoders);
  if (generation !== renderGeneration) {
    return;
  }

  lastInputTokensO200k = counts.o200k;
  const rows = estimateModelCosts(counts, outputTokens, listModels());
  lastSummary = buildCostSummary(rows, {
    chars: chars.chars,
    asOf: PRICING_AS_OF,
  });
  renderRows(rows);
  copyButton.disabled = false;
  setQuickEnabled(true);
  setStatus(
    `${chars.chars} chars · GPT-4o tokens: ${counts.o200k} · prices as of ${PRICING_AS_OF}`,
  );
}

function setOutputPercent(percent: number): void {
  if (!outputTokensInput) {
    return;
  }
  outputTokensInput.value = String(Math.round((lastInputTokensO200k * percent) / 100));
  render();
}

function clearAll(): void {
  resetCopyChrome();
  if (input) {
    input.value = "";
  }
  if (outputTokensInput) {
    outputTokensInput.value = "0";
  }
  lastSummary = "";
  lastInputTokensO200k = 0;
  renderRows([]);
  if (copyButton) {
    copyButton.disabled = true;
  }
  setQuickEnabled(false);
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

function copySummary(): void {
  render();
  if (!lastSummary || !copyButton) {
    return;
  }
  const clipboard = navigator.clipboard;
  if (!clipboard || typeof clipboard.writeText !== "function") {
    showCopyFailure();
    return;
  }
  const generation = ++copyGeneration;
  void clipboard.writeText(lastSummary).then(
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
outputTokensInput?.addEventListener("input", render);
clearButton?.addEventListener("click", clearAll);
copyButton?.addEventListener("click", copySummary);
out25?.addEventListener("click", () => setOutputPercent(25));
out50?.addEventListener("click", () => setOutputPercent(50));
out100?.addEventListener("click", () => setOutputPercent(100));

setStatus(ui.tokenCost!.loading);
void createDefaultEncoders().then((loaded) => {
  encoders = loaded;
  render();
});
