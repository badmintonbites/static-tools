import "@fontsource/manrope/400.css";
import "@fontsource/manrope/600.css";
import "@fontsource/manrope/700.css";
import "@fontsource/syne/700.css";
import {
  computeTiles,
  detectSplitImage,
  splitImage,
  tileFileName,
  type EncodeTileFns,
  type OutputFormat,
  type SplitMode,
  type TileAspect,
  type TileRect,
} from "./lib/gridSplitter";
import { formatCount, getUiMessages } from "./lib/uiMessages";
import "./styles/main.css";

const ui = getUiMessages();

const dropzone = document.querySelector<HTMLElement>("#dropzone");
const fileInput = document.querySelector<HTMLInputElement>("#file");
const fileSummary = document.querySelector<HTMLElement>("#file-summary");
const meta = document.querySelector<HTMLElement>("#meta");
const clearButton = document.querySelector<HTMLButtonElement>("#clear");
const downloadButton = document.querySelector<HTMLButtonElement>("#download");
const splitButton = document.querySelector<HTMLButtonElement>("#split");
const slidesRow = document.querySelector<HTMLElement>("#slides-row");
const gridRow = document.querySelector<HTMLElement>("#grid-row");
const slidesInput = document.querySelector<HTMLInputElement>("#slides");
const rowsInput = document.querySelector<HTMLInputElement>("#rows");
const colsInput = document.querySelector<HTMLInputElement>("#cols");
const mosaic = document.querySelector<HTMLElement>("#mosaic");

let currentFile: File | null = null;
let bitmap: ImageBitmap | null = null;
let lastZip: Blob | undefined;
let lastSingle: Blob | undefined;
let lastName = "slides.zip";
let splitting = false;

function setStatus(message: string): void {
  if (meta) {
    meta.textContent = message;
  }
}

function selectedMode(): SplitMode {
  const checked = document.querySelector<HTMLInputElement>(
    'input[name="mode"]:checked',
  );
  return checked?.value === "grid" ? "grid" : "carousel";
}

function selectedAspect(): TileAspect {
  const checked = document.querySelector<HTMLInputElement>(
    'input[name="aspect"]:checked',
  );
  if (checked?.value === "1:1" || checked?.value === "4:5") {
    return checked.value;
  }
  return "original";
}

function selectedFormat(): OutputFormat {
  const checked = document.querySelector<HTMLInputElement>(
    'input[name="format"]:checked',
  );
  return checked?.value === "image/png" ? "image/png" : "image/jpeg";
}

function syncModeUi(): void {
  const mode = selectedMode();
  if (slidesRow) {
    slidesRow.hidden = mode !== "carousel";
  }
  if (gridRow) {
    gridRow.hidden = mode !== "grid";
  }
}

function clearPreview(): void {
  if (mosaic) {
    mosaic.replaceChildren();
    mosaic.hidden = true;
  }
}

function invalidateOutputs(reason: string): void {
  lastZip = undefined;
  lastSingle = undefined;
  clearPreview();
  if (downloadButton) {
    downloadButton.disabled = true;
    downloadButton.textContent = ui.download!;
  }
  if (currentFile) {
    setStatus(reason);
  }
}

function clearAll(): void {
  currentFile = null;
  if (bitmap) {
    bitmap.close();
    bitmap = null;
  }
  lastZip = undefined;
  lastSingle = undefined;
  if (fileInput) {
    fileInput.value = "";
  }
  if (fileSummary) {
    fileSummary.textContent = "";
  }
  if (splitButton) {
    splitButton.disabled = true;
  }
  if (downloadButton) {
    downloadButton.disabled = true;
    downloadButton.textContent = ui.download!;
  }
  clearPreview();
  setStatus("");
}

async function loadFile(file: File): Promise<void> {
  if (!detectSplitImage(file.name, file.type)) {
    setStatus(
      "Unsupported file. Use JPG, PNG, or WebP (convert HEIC with Image Converter first).",
    );
    if (fileInput) {
      fileInput.value = "";
    }
    return;
  }
  if (bitmap) {
    bitmap.close();
  }
  currentFile = file;
  bitmap = await createImageBitmap(file);
  if (fileSummary) {
    fileSummary.textContent = `${file.name} · ${bitmap.width}×${bitmap.height}`;
  }
  if (splitButton) {
    splitButton.disabled = false;
  }
  lastZip = undefined;
  lastSingle = undefined;
  if (downloadButton) {
    downloadButton.disabled = true;
  }
  clearPreview();
  const megapixels = (bitmap.width * bitmap.height) / 1_000_000;
  if (megapixels > 40) {
    setStatus(
      ui.media!.grid.readyLarge.replaceAll("{n}", megapixels.toFixed(0)),
    );
  } else {
    setStatus(ui.media!.grid.ready);
  }
}

function browserEncode(): EncodeTileFns {
  return {
    getDimensions: async () => {
      if (!bitmap) {
        throw new Error("No image loaded.");
      }
      return { width: bitmap.width, height: bitmap.height };
    },
    encodeTile: async (_source, rect, index, format, quality) => {
      if (!bitmap) {
        throw new Error("No image loaded.");
      }
      const canvas = document.createElement("canvas");
      canvas.width = rect.sw;
      canvas.height = rect.sh;
      const ctx = canvas.getContext("2d");
      if (!ctx) {
        throw new Error(ui.media!.grid.canvasError);
      }
      if (format === "image/jpeg") {
        ctx.fillStyle = "#ffffff";
        ctx.fillRect(0, 0, rect.sw, rect.sh);
      }
      ctx.drawImage(
        bitmap,
        rect.sx,
        rect.sy,
        rect.sw,
        rect.sh,
        0,
        0,
        rect.sw,
        rect.sh,
      );
      const blob = await new Promise<Blob>((resolve, reject) => {
        canvas.toBlob(
          (b) => {
            if (!b) {
              reject(new Error("Encode failed."));
              return;
            }
            resolve(b);
          },
          format,
          quality,
        );
      });
      return { name: tileFileName(index, format), blob };
    },
  };
}

function renderMosaic(tiles: TileRect[], width: number, height: number): void {
  if (!mosaic || !bitmap) {
    return;
  }
  mosaic.replaceChildren();
  mosaic.hidden = false;
  const maxW = Math.min(640, mosaic.clientWidth || 640);
  const scale = maxW / width;
  mosaic.style.width = `${Math.round(width * scale)}px`;
  mosaic.style.aspectRatio = `${width} / ${height}`;
  for (const tile of tiles) {
    const canvas = document.createElement("canvas");
    // Downscale preview tiles — never allocate full-res canvases for mosaic UI.
    canvas.width = Math.max(1, Math.round(tile.sw * scale));
    canvas.height = Math.max(1, Math.round(tile.sh * scale));
    const ctx = canvas.getContext("2d");
    if (!ctx) {
      continue;
    }
    ctx.drawImage(
      bitmap,
      tile.sx,
      tile.sy,
      tile.sw,
      tile.sh,
      0,
      0,
      canvas.width,
      canvas.height,
    );
    canvas.style.left = `${(tile.sx / width) * 100}%`;
    canvas.style.top = `${(tile.sy / height) * 100}%`;
    canvas.style.width = `${(tile.sw / width) * 100}%`;
    canvas.style.height = `${(tile.sh / height) * 100}%`;
    mosaic.appendChild(canvas);
  }
}

async function runSplit(): Promise<void> {
  if (!currentFile || !bitmap || splitting) {
    return;
  }
  const megapixels = (bitmap.width * bitmap.height) / 1_000_000;
  if (
    megapixels > 40 &&
    !window.confirm(
      `Large image (${megapixels.toFixed(0)} MP). Full-resolution split may be slow or memory-heavy.\n\nContinue anyway?`,
    )
  ) {
    setStatus(ui.media!.grid.cancelled);
    return;
  }
  splitting = true;
  if (splitButton) {
    splitButton.disabled = true;
  }
  if (downloadButton) {
    downloadButton.disabled = true;
  }
  setStatus(ui.media!.grid.splitting);
  try {
    const mode = selectedMode();
    const aspect = selectedAspect();
    const format = selectedFormat();
    const slides = Number(slidesInput?.value || 3);
    const rows = Number(rowsInput?.value || 3);
    const cols = Number(colsInput?.value || 3);
    const rects = computeTiles({
      width: bitmap.width,
      height: bitmap.height,
      mode,
      slides,
      rows,
      cols,
      aspect,
    });
    renderMosaic(rects, bitmap.width, bitmap.height);
    const result = await splitImage(
      {
        name: currentFile.name,
        type: currentFile.type,
        source: currentFile,
      },
      { mode, slides, rows, cols, aspect, format },
      browserEncode(),
    );
    lastZip = result.zipBlob;
    lastSingle = result.singleBlob ?? result.tiles[0]?.blob;
    lastName = result.zipBlob
      ? "carousel-slides.zip"
      : result.tiles[0]?.name || "slide-01.jpg";
    if (downloadButton) {
      downloadButton.disabled = result.tiles.length === 0;
      downloadButton.textContent = result.zipBlob
        ? "Download ZIP"
        : "Download";
    }
    setStatus(result.tiles.length === 1 ? ui.media!.grid.tileReadyOne : formatCount(ui.media!.grid.tilesReady, result.tiles.length));
  } catch (err) {
    setStatus(err instanceof Error ? err.message : ui.media!.grid.failed);
  } finally {
    splitting = false;
    if (splitButton) {
      splitButton.disabled = !currentFile;
    }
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
  if (lastZip) {
    triggerDownload(lastZip, lastName);
    return;
  }
  if (lastSingle) {
    triggerDownload(lastSingle, lastName);
  }
}

function onFiles(files: FileList | File[] | null): void {
  const file = files?.[0];
  if (!file) {
    return;
  }
  void loadFile(file);
}

dropzone?.addEventListener("click", () => fileInput?.click());
dropzone?.addEventListener("keydown", (event) => {
  if (event.key === "Enter" || event.key === " ") {
    event.preventDefault();
    fileInput?.click();
  }
});
fileInput?.addEventListener("change", () => onFiles(fileInput.files));
fileInput?.addEventListener("click", (event) => event.stopPropagation());

(["dragenter", "dragover"] as const).forEach((type) => {
  dropzone?.addEventListener(type, (event) => {
    event.preventDefault();
    dropzone.classList.add("dropzone--active");
  });
});
(["dragleave", "drop"] as const).forEach((type) => {
  dropzone?.addEventListener(type, (event) => {
    event.preventDefault();
    dropzone.classList.remove("dropzone--active");
  });
});
dropzone?.addEventListener("drop", (event) => {
  onFiles(event.dataTransfer?.files ?? null);
});

document.querySelectorAll<HTMLInputElement>('input[name="mode"]').forEach((el) => {
  el.addEventListener("change", () => {
    syncModeUi();
    if (lastZip || lastSingle) {
      invalidateOutputs("Options changed — split again.");
    }
  });
});
document
  .querySelectorAll<HTMLInputElement>('input[name="aspect"], input[name="format"]')
  .forEach((el) => {
    el.addEventListener("change", () => {
      if (lastZip || lastSingle) {
        invalidateOutputs("Options changed — split again.");
      }
    });
  });
for (const input of [slidesInput, rowsInput, colsInput]) {
  input?.addEventListener("change", () => {
    if (lastZip || lastSingle) {
      invalidateOutputs("Options changed — split again.");
    }
  });
  input?.addEventListener("input", () => {
    if (lastZip || lastSingle) {
      invalidateOutputs("Options changed — split again.");
    }
  });
}
clearButton?.addEventListener("click", clearAll);
splitButton?.addEventListener("click", () => {
  void runSplit();
});
downloadButton?.addEventListener("click", downloadResults);

syncModeUi();
