import "@fontsource/manrope/400.css";
import "@fontsource/manrope/600.css";
import "@fontsource/manrope/700.css";
import "@fontsource/syne/700.css";
import {
  composePreviewPng,
  containRect,
  detectMediaKind,
  getPlatformOverlay,
  type ComposeFns,
  type PlatformId,
} from "./lib/safeZonePreview";
import { formatCount, getUiMessages } from "./lib/uiMessages";
import "./styles/main.css";

const ui = getUiMessages();

const dropzone = document.querySelector<HTMLElement>("#dropzone");
const fileInput = document.querySelector<HTMLInputElement>("#file");
const fileSummary = document.querySelector<HTMLElement>("#file-summary");
const meta = document.querySelector<HTMLElement>("#meta");
const clearButton = document.querySelector<HTMLButtonElement>("#clear");
const downloadButton = document.querySelector<HTMLButtonElement>("#download");
const showOverlays = document.querySelector<HTMLInputElement>("#show-overlays");
const previewStage = document.querySelector<HTMLElement>("#preview-stage");
const previewFrame = document.querySelector<HTMLElement>("#preview-frame");
const previewImage = document.querySelector<HTMLImageElement>("#preview-image");
const previewVideo = document.querySelector<HTMLVideoElement>("#preview-video");
const overlayLayer = document.querySelector<HTMLElement>("#overlay-layer");

let objectUrl: string | null = null;
let mediaKind: "image" | "video" | null = null;

function setStatus(message: string): void {
  if (meta) {
    meta.textContent = message;
  }
}

function selectedPlatform(): PlatformId {
  const checked = document.querySelector<HTMLInputElement>(
    'input[name="platform"]:checked',
  );
  const value = checked?.value;
  if (value === "reels" || value === "shorts" || value === "tiktok") {
    return value;
  }
  return "tiktok";
}

function revokeUrl(): void {
  if (objectUrl) {
    URL.revokeObjectURL(objectUrl);
    objectUrl = null;
  }
}

function renderOverlays(): void {
  if (!overlayLayer) {
    return;
  }
  overlayLayer.replaceChildren();
  const visible = showOverlays?.checked !== false;
  overlayLayer.hidden = !visible;
  if (!visible) {
    return;
  }
  for (const region of getPlatformOverlay(selectedPlatform())) {
    const el = document.createElement("div");
    el.className = "overlay-region";
    el.style.left = `${region.x * 100}%`;
    el.style.top = `${region.y * 100}%`;
    el.style.width = `${region.w * 100}%`;
    el.style.height = `${region.h * 100}%`;
    const label = document.createElement("span");
    label.className = "overlay-label";
    label.textContent = region.label;
    el.appendChild(label);
    overlayLayer.appendChild(el);
  }
}

function clearMedia(): void {
  revokeUrl();
  mediaKind = null;
  if (previewImage) {
    previewImage.removeAttribute("src");
    previewImage.hidden = true;
  }
  if (previewVideo) {
    previewVideo.pause();
    previewVideo.removeAttribute("src");
    previewVideo.load();
    previewVideo.hidden = true;
  }
  if (previewStage) {
    previewStage.hidden = true;
  }
  if (fileInput) {
    fileInput.value = "";
  }
  if (fileSummary) {
    fileSummary.textContent = "";
  }
  if (downloadButton) {
    downloadButton.disabled = true;
  }
  if (overlayLayer) {
    overlayLayer.replaceChildren();
  }
  setStatus("");
}

function loadFile(file: File): void {
  const kind = detectMediaKind(file.name, file.type);
  if (!kind) {
    const lower = file.name.toLowerCase();
    const mime = file.type.toLowerCase();
    if (mime === "image/svg+xml" || lower.endsWith(".svg")) {
      setStatus(ui.media!.safeZone.svgUnsupported);
    } else {
      setStatus(ui.media!.safeZone.unsupported);
    }
    if (fileInput) {
      fileInput.value = "";
    }
    return;
  }
  revokeUrl();
  objectUrl = URL.createObjectURL(file);
  mediaKind = kind;
  if (fileSummary) {
    fileSummary.textContent = file.name;
  }
  if (previewStage) {
    previewStage.hidden = false;
  }
  if (kind === "image" && previewImage && previewVideo) {
    previewVideo.hidden = true;
    previewVideo.pause();
    previewImage.hidden = false;
    previewImage.src = objectUrl;
  } else if (previewImage && previewVideo && objectUrl) {
    previewImage.hidden = true;
    previewVideo.hidden = false;
    previewVideo.src = objectUrl;
    void previewVideo.play().catch(() => {
      /* autoplay may be blocked; controls remain */
    });
  }
  if (downloadButton) {
    downloadButton.disabled = false;
  }
  renderOverlays();
  setStatus(`${kind} · ${selectedPlatform()} overlays`);
}

function browserComposeFns(): ComposeFns {
  let canvasEl: HTMLCanvasElement | null = null;
  let ctx2d: CanvasRenderingContext2D | null = null;

  return {
    createCanvas: (width, height) => {
      canvasEl = document.createElement("canvas");
      canvasEl.width = width;
      canvasEl.height = height;
      ctx2d = canvasEl.getContext("2d");
      if (!ctx2d) {
        throw new Error(ui.media!.grid.canvasError);
      }
      ctx2d.fillStyle = "#0c1b24";
      ctx2d.fillRect(0, 0, width, height);
      return canvasEl;
    },
    drawMedia: async (_ctx, canvas) => {
      if (!ctx2d) {
        throw new Error("Missing canvas context.");
      }
      const cw = canvas.width;
      const ch = canvas.height;
      if (mediaKind === "image" && previewImage && !previewImage.hidden) {
        const iw = previewImage.naturalWidth || cw;
        const ih = previewImage.naturalHeight || ch;
        const box = containRect(iw, ih, cw, ch);
        ctx2d.drawImage(previewImage, box.x, box.y, box.w, box.h);
        return;
      }
      if (mediaKind === "video" && previewVideo && !previewVideo.hidden) {
        const iw = previewVideo.videoWidth || cw;
        const ih = previewVideo.videoHeight || ch;
        const box = containRect(iw, ih, cw, ch);
        ctx2d.drawImage(previewVideo, box.x, box.y, box.w, box.h);
      }
    },
    fillRegion: (_ctx, _region, px) => {
      if (!ctx2d) {
        return;
      }
      ctx2d.fillStyle = "rgba(11, 110, 95, 0.38)";
      ctx2d.fillRect(px.x, px.y, px.w, px.h);
      ctx2d.strokeStyle = "rgba(244, 250, 248, 0.85)";
      ctx2d.lineWidth = 2;
      ctx2d.strokeRect(px.x + 1, px.y + 1, px.w - 2, px.h - 2);
    },
    strokeLabel: (_ctx, region, px) => {
      if (!ctx2d) {
        return;
      }
      ctx2d.fillStyle = "rgba(12, 27, 36, 0.82)";
      ctx2d.font = "600 28px Manrope, sans-serif";
      const pad = 12;
      const text = region.label;
      const metrics = ctx2d.measureText(text);
      const tw = metrics.width + pad * 2;
      const th = 40;
      const lx = px.x + pad;
      const ly = px.y + pad;
      ctx2d.fillRect(lx, ly, tw, th);
      ctx2d.fillStyle = "#f4faf8";
      ctx2d.fillText(text, lx + pad, ly + 28);
    },
    toPngBlob: (canvas) =>
      new Promise((resolve, reject) => {
        const el = canvas as HTMLCanvasElement;
        el.toBlob((blob) => {
          if (!blob) {
            reject(new Error(ui.media!.safeZone.pngFailed));
            return;
          }
          resolve(blob);
        }, "image/png");
      }),
  };
}

async function downloadPreview(): Promise<void> {
  if (!mediaKind) {
    return;
  }
  const frame = previewFrame;
  const width = 1080;
  const height = 1920;
  try {
    const blob = await composePreviewPng(
      {
        width,
        height,
        platform: selectedPlatform(),
        showOverlays: showOverlays?.checked !== false,
      },
      browserComposeFns(),
    );
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = `safe-zone-${selectedPlatform()}.png`;
    anchor.click();
    URL.revokeObjectURL(url);
    setStatus(`Saved preview · ${selectedPlatform()}`);
  } catch (err) {
    setStatus(err instanceof Error ? err.message : ui.media!.safeZone.exportFailed);
  }
  void frame;
}

function onFiles(files: FileList | File[] | null): void {
  const file = files?.[0];
  if (!file) {
    return;
  }
  loadFile(file);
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
  const dt = event.dataTransfer;
  onFiles(dt?.files ?? null);
});

document.querySelectorAll<HTMLInputElement>('input[name="platform"]').forEach((el) => {
  el.addEventListener("change", () => {
    renderOverlays();
    if (mediaKind) {
      setStatus(`${mediaKind} · ${selectedPlatform()} overlays`);
    }
  });
});
showOverlays?.addEventListener("change", () => renderOverlays());
clearButton?.addEventListener("click", clearMedia);
downloadButton?.addEventListener("click", () => {
  void downloadPreview();
});
