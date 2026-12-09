import "@fontsource/manrope/400.css";
import "@fontsource/manrope/600.css";
import "@fontsource/manrope/700.css";
import "@fontsource/syne/700.css";
import {
  convertImages,
  detectInputKind,
  softLimitWarning,
  type ConvertFileInput,
  type ConvertResultItem,
  type DecodeFns,
  type OutputFormat,
} from "./lib/imageConverter";
import { formatCount, getUiMessages } from "./lib/uiMessages";
import "./styles/main.css";

const ui = getUiMessages();

const dropzone = document.querySelector<HTMLElement>("#dropzone");
const fileInput = document.querySelector<HTMLInputElement>("#file");
const dropLabel = document.querySelector<HTMLElement>("#drop-label");
const fileSummary = document.querySelector<HTMLElement>("#file-summary");
const meta = document.querySelector<HTMLElement>("#meta");
const outputPanel = document.querySelector<HTMLElement>("#output-panel");
const resultList = document.querySelector<HTMLElement>("#result-list");
const convertButton = document.querySelector<HTMLButtonElement>("#convert");
const downloadButton = document.querySelector<HTMLButtonElement>("#download");
const clearButton = document.querySelector<HTMLButtonElement>("#clear");

let selectedFiles: File[] = [];
let lastResults: ConvertResultItem[] = [];
let lastZip: Blob | undefined;
let converting = false;

function selectedFormat(): OutputFormat {
  const checked = document.querySelector<HTMLInputElement>(
    'input[name="format"]:checked',
  );
  return checked?.value === "image/png" ? "image/png" : "image/jpeg";
}

function setStatus(message: string): void {
  if (meta) {
    meta.textContent = message;
  }
}

function refreshFileSummary(): void {
  if (!fileSummary || !convertButton || !dropLabel) {
    return;
  }
  if (selectedFiles.length === 0) {
    dropLabel.textContent = ui.media!.imageConverter.dropHint;
    fileSummary.textContent = "";
    convertButton.disabled = true;
    return;
  }
  dropLabel.textContent = `${selectedFiles.length} file${
    selectedFiles.length === 1 ? "" : "s"
  } ready`;
  const total = selectedFiles.reduce((sum, f) => sum + f.size, 0);
  const mb = (total / (1024 * 1024)).toFixed(1);
  fileSummary.textContent = `${mb} MB total`;
  convertButton.disabled = converting;
  const warn = softLimitWarning(selectedFiles);
  if (warn) {
    setStatus(warn);
  }
}

function addFiles(list: FileList | File[]): void {
  const next = Array.from(list);
  const accepted: File[] = [];
  const rejected: string[] = [];
  for (const file of next) {
    if (detectInputKind(file.name, file.type)) {
      accepted.push(file);
    } else {
      rejected.push(file.name || "file");
    }
  }
  selectedFiles = selectedFiles.concat(accepted);
  refreshFileSummary();
  if (rejected.length > 0) {
    setStatus(
      `Skipped unsupported: ${rejected.slice(0, 5).join(", ")}${
        rejected.length > 5 ? "…" : ""
      }`,
    );
  } else if (!softLimitWarning(selectedFiles)) {
    setStatus("");
  }
}

async function blobToCanvasBlob(
  source: Blob,
  format: OutputFormat,
  quality: number,
): Promise<Blob> {
  if (typeof createImageBitmap !== "function") {
    throw new Error("This browser cannot decode that image format.");
  }
  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(source);
  } catch {
    throw new Error(
      ui.media!.imageConverter.decodeError,
    );
  }
  try {
    const canvas = document.createElement("canvas");
    canvas.width = bitmap.width;
    canvas.height = bitmap.height;
    const ctx = canvas.getContext("2d");
    if (!ctx) {
      throw new Error("Canvas unavailable.");
    }
    ctx.drawImage(bitmap, 0, 0);
    const blob = await new Promise<Blob | null>((resolve) => {
      canvas.toBlob(
        (result) => resolve(result),
        format,
        format === "image/jpeg" ? quality : undefined,
      );
    });
    if (!blob) {
      throw new Error("Failed to encode output image.");
    }
    return blob;
  } finally {
    bitmap.close();
  }
}

const browserDecode: DecodeFns = {
  async decodeHeic(source, format, quality) {
    const { heicTo } = await import("heic-to");
    const blob = source as Blob;
    return heicTo({
      blob,
      type: format,
      quality,
    });
  },
  async decodeRaster(source, format, quality) {
    return blobToCanvasBlob(source as Blob, format, quality);
  },
};

function renderResults(results: ConvertResultItem[]): void {
  if (!resultList || !outputPanel || !downloadButton) {
    return;
  }
  resultList.replaceChildren();
  for (const item of results) {
    const li = document.createElement("li");
    li.className = item.ok ? "result-ok" : "result-fail";
    if (item.ok) {
      li.textContent = `✓ ${item.sourceName} → ${item.name}`;
    } else {
      li.textContent = `✗ ${item.sourceName || item.name}: ${item.error}`;
    }
    resultList.append(li);
  }
  outputPanel.hidden = results.length === 0;
  const successes = results.filter((r) => r.ok);
  downloadButton.disabled = successes.length === 0 || converting;
  downloadButton.textContent =
    successes.length >= 2 ? "Download ZIP" : "Download";
}

async function runConvert(): Promise<void> {
  if (converting || selectedFiles.length === 0) {
    return;
  }
  const batchWarn = softLimitWarning(selectedFiles);
  if (batchWarn && !window.confirm(`${batchWarn}\n\nContinue anyway?`)) {
    setStatus(ui.media!.imageConverter.cancelled);
    return;
  }
  converting = true;
  refreshFileSummary();
  if (downloadButton) {
    downloadButton.disabled = true;
  }
  setStatus(ui.media!.imageConverter.converting);
  lastResults = [];
  lastZip = undefined;
  renderResults([]);

  const inputs: ConvertFileInput[] = selectedFiles.map((file) => ({
    name: file.name,
    type: file.type,
    size: file.size,
    source: file,
  }));

  try {
    const result = await convertImages(inputs, {
      format: selectedFormat(),
      decode: browserDecode,
      onProgress: (info) => {
        setStatus(
          `Converting ${info.index + 1}/${inputs.length}: ${info.name}${
            info.ok ? "" : " (failed)"
          }`,
        );
      },
    });
    lastResults = result.results;
    lastZip = result.zipBlob;
    renderResults(result.results);
    const ok = result.results.filter((r) => r.ok).length;
    const fail = result.results.length - ok;
    const parts = [`${ok} converted`];
    if (fail > 0) {
      parts.push(`${fail} failed`);
    }
    if (result.warning) {
      parts.push(result.warning);
    }
    setStatus(parts.join(" · "));
  } catch (err) {
    setStatus(err instanceof Error ? err.message : ui.media!.imageConverter.failed);
  } finally {
    converting = false;
    refreshFileSummary();
    renderResults(lastResults);
  }
}

function triggerDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  anchor.click();
  URL.revokeObjectURL(url);
}

function downloadResults(): void {
  const successes = lastResults.filter(
    (r): r is Extract<ConvertResultItem, { ok: true }> => r.ok,
  );
  if (successes.length === 0) {
    return;
  }
  if (successes.length >= 2 && lastZip) {
    triggerDownload(lastZip, "converted-images.zip");
    return;
  }
  triggerDownload(successes[0].blob, successes[0].name);
}

function invalidateOutputs(reason: string): void {
  lastResults = [];
  lastZip = undefined;
  renderResults([]);
  if (downloadButton) {
    downloadButton.disabled = true;
    downloadButton.textContent = ui.download!;
  }
  setStatus(reason);
}

function clearAll(): void {
  selectedFiles = [];
  lastResults = [];
  lastZip = undefined;
  if (fileInput) {
    fileInput.value = "";
  }
  refreshFileSummary();
  renderResults([]);
  setStatus("");
  if (downloadButton) {
    downloadButton.disabled = true;
    downloadButton.textContent = ui.download!;
  }
}

dropzone?.addEventListener("click", (event) => {
  if ((event.target as HTMLElement).closest("button, label, input")) {
    return;
  }
  fileInput?.click();
});

dropzone?.addEventListener("keydown", (event) => {
  if (event.key === "Enter" || event.key === " ") {
    event.preventDefault();
    fileInput?.click();
  }
});

fileInput?.addEventListener("change", () => {
  if (fileInput.files) {
    addFiles(fileInput.files);
    fileInput.value = "";
  }
});

for (const eventName of ["dragenter", "dragover"] as const) {
  dropzone?.addEventListener(eventName, (event) => {
    event.preventDefault();
    dropzone.classList.add("dropzone--active");
  });
}

dropzone?.addEventListener("dragleave", () => {
  dropzone.classList.remove("dropzone--active");
});

dropzone?.addEventListener("drop", (event) => {
  event.preventDefault();
  dropzone.classList.remove("dropzone--active");
  const files = event.dataTransfer?.files;
  if (files && files.length > 0) {
    addFiles(files);
  }
});

convertButton?.addEventListener("click", () => {
  void runConvert();
});
downloadButton?.addEventListener("click", downloadResults);
clearButton?.addEventListener("click", clearAll);
document.querySelectorAll('input[name="format"]').forEach((el) => {
  el.addEventListener("change", () => {
    if (lastResults.length > 0 || lastZip) {
      invalidateOutputs("Options changed — convert again.");
    }
  });
});

refreshFileSummary();
