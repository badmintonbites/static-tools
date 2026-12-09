export type PlatformId = "tiktok" | "reels" | "shorts";

export type OverlayRegion = {
  id: string;
  label: string;
  /** Normalized 0–1 of the preview frame. */
  x: number;
  y: number;
  w: number;
  h: number;
};

export type MediaKind = "image" | "video";

export type PixelRect = { x: number; y: number; w: number; h: number };

export type ComposeOptions = {
  width: number;
  height: number;
  platform: PlatformId;
  showOverlays: boolean;
};

/**
 * Injectable canvas helpers so Vitest can exercise compose without a DOM.
 * `ctx` is an opaque bag the injectors may mutate.
 */
export type ComposeFns = {
  createCanvas: (width: number, height: number) => { width: number; height: number };
  drawMedia: (
    ctx: Record<string, unknown>,
    canvas: { width: number; height: number },
  ) => void | Promise<void>;
  fillRegion: (
    ctx: Record<string, unknown>,
    region: OverlayRegion,
    px: PixelRect,
  ) => void;
  strokeLabel: (
    ctx: Record<string, unknown>,
    region: OverlayRegion,
    px: PixelRect,
  ) => void;
  toPngBlob: (
    canvas: { width: number; height: number },
    ctx: Record<string, unknown>,
  ) => Promise<Blob>;
};

const PLATFORMS: PlatformId[] = ["tiktok", "reels", "shorts"];

/** Shared geometry; labels vary per platform. */
const GEOMETRY: Omit<OverlayRegion, "label">[] = [
  { id: "top", x: 0, y: 0, w: 1, h: 0.09 },
  { id: "right", x: 0.86, y: 0.28, w: 0.14, h: 0.42 },
  { id: "bottom", x: 0, y: 0.82, w: 1, h: 0.18 },
];

const LABELS: Record<PlatformId, Record<string, string>> = {
  tiktok: {
    top: "Username / status",
    right: "Like · comment · share",
    bottom: "Captions / sound",
  },
  reels: {
    top: "Reel chrome",
    right: "Actions / likes",
    bottom: "Caption band",
  },
  shorts: {
    top: "Title / channel",
    right: "Like · comment",
    bottom: "Caption / subscribe",
  },
};

const IMAGE_EXT = /\.(jpe?g|png|webp|gif|bmp)$/i;
const VIDEO_EXT = /\.(mp4|webm|mov|m4v|ogg)$/i;
const IMAGE_MIME = /^image\//i;
const VIDEO_MIME = /^video\//i;

export function listPlatforms(): PlatformId[] {
  return [...PLATFORMS];
}

export function isRegionInUnitSquare(region: OverlayRegion): boolean {
  if (region.w <= 0 || region.h <= 0) {
    return false;
  }
  if (region.x < 0 || region.y < 0) {
    return false;
  }
  if (region.x + region.w > 1 + 1e-9) {
    return false;
  }
  if (region.y + region.h > 1 + 1e-9) {
    return false;
  }
  return true;
}

export function getPlatformOverlay(platform: PlatformId): OverlayRegion[] {
  const labels = LABELS[platform];
  if (!labels) {
    throw new Error(`Unknown platform: ${String(platform)}`);
  }
  return GEOMETRY.map((g) => ({
    ...g,
    label: labels[g.id]!,
  }));
}

/** SVG can carry script; reject rather than loading into the preview/export path. */
export function isRejectedSvg(name: string, type: string): boolean {
  const mime = type.trim().toLowerCase().split(";", 1)[0]!.trim();
  if (mime === "image/svg+xml") {
    return true;
  }
  return /\.svg$/i.test(name.trim());
}

export function detectMediaKind(name: string, type: string): MediaKind | null {
  if (isRejectedSvg(name, type)) {
    return null;
  }
  const mime = type.trim().toLowerCase().split(";", 1)[0]!.trim();
  if (mime && IMAGE_MIME.test(mime)) {
    return "image";
  }
  if (mime && VIDEO_MIME.test(mime)) {
    return "video";
  }
  const base = name.trim();
  if (!base) {
    return null;
  }
  if (IMAGE_EXT.test(base)) {
    return "image";
  }
  if (VIDEO_EXT.test(base)) {
    return "video";
  }
  return null;
}

export function regionToPixels(
  region: OverlayRegion,
  width: number,
  height: number,
): PixelRect {
  return {
    x: Math.round(region.x * width),
    y: Math.round(region.y * height),
    w: Math.max(1, Math.round(region.w * width)),
    h: Math.max(1, Math.round(region.h * height)),
  };
}

/** object-fit: contain destination rect inside a frame. */
export function containRect(
  mediaWidth: number,
  mediaHeight: number,
  frameWidth: number,
  frameHeight: number,
): PixelRect {
  if (!(mediaWidth > 0) || !(mediaHeight > 0) || !(frameWidth > 0) || !(frameHeight > 0)) {
    return { x: 0, y: 0, w: Math.max(0, frameWidth), h: Math.max(0, frameHeight) };
  }
  const scale = Math.min(frameWidth / mediaWidth, frameHeight / mediaHeight);
  const w = mediaWidth * scale;
  const h = mediaHeight * scale;
  return {
    x: (frameWidth - w) / 2,
    y: (frameHeight - h) / 2,
    w,
    h,
  };
}

export async function composePreviewPng(
  options: ComposeOptions,
  fns: ComposeFns,
): Promise<Blob> {
  const { width, height, platform, showOverlays } = options;
  if (!(width > 0) || !(height > 0)) {
    throw new Error("Preview size must be positive.");
  }
  const canvas = fns.createCanvas(Math.round(width), Math.round(height));
  const ctx: Record<string, unknown> = {};
  await fns.drawMedia(ctx, canvas);
  if (showOverlays) {
    for (const region of getPlatformOverlay(platform)) {
      const px = regionToPixels(region, canvas.width, canvas.height);
      fns.fillRegion(ctx, region, px);
      fns.strokeLabel(ctx, region, px);
    }
  }
  return fns.toPngBlob(canvas, ctx);
}
