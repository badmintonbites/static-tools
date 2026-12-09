import "@fontsource/manrope/400.css";
import "@fontsource/manrope/600.css";
import "@fontsource/manrope/700.css";
import "@fontsource/syne/700.css";
import {
  compressToMaxBytes,
  detectCompressibleImage,
  formatBytes,
  parseSizeToBytes,
  softLimitWarning,
  type CompressFileInput,
  type CompressResultItem,
  type EncodeFns,
} from "./lib/sizeCompressor";
import { formatCount, getUiMessages } from "./lib/uiMessages";
import "./styles/main.css";

const ui = getUiMessages();

const dropzone = document.querySelector<HTMLElement>("#dropzone");
const fileInput = document.querySelector<HTMLInputElement>("#file");
const targetInput = document.querySelector<HTMLInputElement>("#target");
const dropLabel = document.querySelector<HTMLElement>("#drop-label");
const fileSummary = document.querySelector<HTMLElement>("#file-summary");
const meta = document.querySelector<HTMLElement>("#meta");
const outputPanel = document.querySelector<HTMLElement>("#output-panel");
const resultList = document.querySelector<HTMLElement>("#result-list");
const compressButton = document.querySelector<HTMLButtonElement>("#compress");
const downloadButton = document.querySelector<HTMLButtonElement>("#download");
const clearButton = document.querySelector<HTMLButtonElement>("#clear");

let selectedFiles: File[] = [];
let lastResults: CompressResultItem[] = [];
let lastZip: Blob | undefined;
let compressing = false;

const bitmapCache = new Map<object, ImageBitmap>();

function clearBitmapCache(): void {
  for (const bitmap of bitmapCache.values()) {
    bitmap.close();
  }
  bitmapCache.clear();
}

function setStatus(message: string): void {
  if (meta) {
    meta.textContent = message;
  }
}

function isHeicLike(file: File): boolean {
  const mime = file.type.toLowerCase().split(";", 1)[0].trim();
  if (
    mime === "image/heic" ||
    mime === "image/heif" ||
    mime === "image/heic-sequence" ||
    mime === "image/heif-sequence"
  ) {
    return true;
  }
  return /\.hei[cf]$/i.test(file.name);
}

async function loadBitmap(source: unknown): Promise<ImageBitmap> {
  const blob = source as Blob;
  const cached = bitmapCache.get(blob);
  if (cached) {
    return cached;
  }
  if (typeof createImageBitmap !== "function") {
    throw new Error("This browser cannot decode images.");
  }
  let bitmap: ImageBitmap;
  const file = source as File;
  if (source instanceof Blob && isHeicLike(file)) {
    const { heicTo } = await import("heic-to");
    bitmap = await heicTo({ blob, type: "bitmap" });
  } else {
    try {
      bitmap = await createImageBitmap(blob, {
        imageOrientation: "from-image",
      });
    } catch {
      throw new Error(
        ui.media!.sizeCompressor.decodeError,
      );
    }
  }
  bitmapCache.set(blob, bitmap);
  return bitmap;
}

const browserEncode: EncodeFns = {
  async getDimensions(source) {
    const bitmap = await loadBitmap(source);
    return { width: bitmap.width, height: bitmap.height };
  },
  async encodeJpeg(source, opts) {
    const bitmap = await loadBitmap(source);
    const canvas = document.createElement("canvas");
    canvas.width = opts.width;
    canvas.height = opts.height;
    const ctx = canvas.getContext("2d");
    if (!ctx) {
      throw new Error("Canvas unavailable.");
    }
    ctx.fillStyle = opts.background;
    ctx.fillRect(0, 0, opts.width, opts.height);
    ctx.drawImage(bitmap, 0, 0, opts.width, opts.height);
    const blob = await new Promise<Blob | null>((resolve) => {
      canvas.toBlob((result) => resolve(result), "image/jpeg", opts.quality);
    });
    if (!blob) {
      throw new Error("Failed to encode JPEG.");
    }
    return blob;
  },
  async toBlob(source) {
    return source as Blob;
  },
};

function refreshFileSummary(): void {
  if (!fileSummary || !compressButton || !dropLabel) {
    return;
  }
  if (selectedFiles.length === 0) {
    dropLabel.textContent = ui.media!.sizeCompressor.dropHint;
    fileSummary.textContent = "";
    compressButton.disabled = true;
    return;
  }
  dropLabel.textContent = `${selectedFiles.length} file${
    selectedFiles.length === 1 ? "" : "s"
  } ready`;
  const total = selectedFiles.reduce((sum, f) => sum + f.size, 0);
  fileSummary.textContent = `${formatBytes(total)} total`;
  compressButton.disabled = compressing;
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
    if (detectCompressibleImage(file.name, file.type)) {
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

function renderResults(results: CompressResultItem[]): void {
  if (!resultList || !outputPanel || !downloadButton) {
    return;
  }
  resultList.replaceChildren();
  for (const item of results) {
    const li = document.createElement("li");
    li.className = item.ok ? "result-ok" : "result-fail";
    if (item.ok) {
      const note = item.passedThrough
        ? "already under limit"
        : `${formatBytes(item.bytes)}${
            item.quality !== undefined
              ? ` · q=${item.quality.toFixed(2)}`
              : ""
          }`;
      li.textContent = `✓ ${item.sourceName} → ${item.name} (${note})`;
    } else {
      li.textContent = `✗ ${item.sourceName || item.name}: ${item.error}`;
    }
    resultList.append(li);
  }
  outputPanel.hidden = results.length === 0;
  const successes = results.filter((r) => r.ok);
  downloadButton.disabled = successes.length === 0 || compressing;
  downloadButton.textContent =
    successes.length >= 2 ? "Download ZIP" : "Download";
}

async function runCompress(): Promise<void> {
  if (compressing || selectedFiles.length === 0) {
    return;
  }
  const maxBytes = parseSizeToBytes(targetInput?.value ?? "");
  if (maxBytes === null) {
    setStatus(ui.media!.sizeCompressor.invalidTarget);
    targetInput?.focus();
    return;
  }

  const batchWarn = softLimitWarning(selectedFiles);
  if (batchWarn && !window.confirm(`${batchWarn}\n\nContinue anyway?`)) {
    setStatus(ui.media!.sizeCompressor.cancelled);
    return;
  }

  compressing = true;
  clearBitmapCache();
  refreshFileSummary();
  if (downloadButton) {
    downloadButton.disabled = true;
  }
  setStatus(ui.media!.sizeCompressor.compressing.replaceAll("{size}", formatBytes(maxBytes)));
  lastResults = [];
  lastZip = undefined;
  renderResults([]);

  const inputs: CompressFileInput[] = selectedFiles.map((file) => ({
    name: file.name,
    type: file.type,
    size: file.size,
    source: file,
  }));

  try {
    const result = await compressToMaxBytes(inputs, {
      maxBytes,
      encode: browserEncode,
      onProgress: (info) => {
        setStatus(
          `Compressing ${info.index + 1}/${inputs.length}: ${info.name}${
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
    const parts = [
      `Target ${formatBytes(maxBytes)}`,
      `${ok} ok`,
    ];
    if (fail > 0) {
      parts.push(`${fail} failed`);
    }
    if (result.warning) {
      parts.push(result.warning);
    }
    setStatus(parts.join(" · "));
  } catch (err) {
    setStatus(err instanceof Error ? err.message : ui.media!.sizeCompressor.failed);
  } finally {
    clearBitmapCache();
    compressing = false;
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
    (r): r is Extract<CompressResultItem, { ok: true }> => r.ok,
  );
  if (successes.length === 0) {
    return;
  }
  if (successes.length >= 2 && lastZip) {
    triggerDownload(lastZip, "compressed-images.zip");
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
  clearBitmapCache();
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

compressButton?.addEventListener("click", () => {
  void runCompress();
});
downloadButton?.addEventListener("click", downloadResults);
clearButton?.addEventListener("click", clearAll);
targetInput?.addEventListener("input", () => {
  if (lastResults.length > 0 || lastZip) {
    invalidateOutputs("Options changed — compress again.");
  }
});
targetInput?.addEventListener("change", () => {
  if (lastResults.length > 0 || lastZip) {
    invalidateOutputs("Options changed — compress again.");
  }
});

refreshFileSummary();
