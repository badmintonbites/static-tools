import { buildZip } from "./imageConverter";

export type SplitMode = "carousel" | "grid";
export type TileAspect = "original" | "1:1" | "4:5";
export type OutputFormat = "image/jpeg" | "image/png";

export type TileRect = {
  sx: number;
  sy: number;
  sw: number;
  sh: number;
};

export type ComputeTilesOptions = {
  width: number;
  height: number;
  mode: SplitMode;
  slides?: number;
  rows?: number;
  cols?: number;
  aspect: TileAspect;
};

export type SplitFileInput = {
  name: string;
  type: string;
  source: unknown;
};

export type SplitOptions = {
  mode: SplitMode;
  slides?: number;
  rows?: number;
  cols?: number;
  aspect: TileAspect;
  format: OutputFormat;
  quality?: number;
};

export type EncodeTileFns = {
  getDimensions: (source: unknown) => Promise<{ width: number; height: number }>;
  encodeTile: (
    source: unknown,
    rect: TileRect,
    index: number,
    format: OutputFormat,
    quality: number,
  ) => Promise<{ name: string; blob: Blob }>;
};

export type SplitResult = {
  tiles: Array<{ name: string; blob: Blob }>;
  zipBlob?: Blob;
  singleBlob?: Blob;
};

const IMAGE_EXT = /\.(jpe?g|png|webp)$/i;
const IMAGE_MIME = /^(image\/jpeg|image\/jpg|image\/png|image\/webp)$/i;

export function detectSplitImage(name: string, type: string): boolean {
  const mime = type.trim().toLowerCase().split(";", 1)[0]!.trim();
  if (mime && IMAGE_MIME.test(mime)) {
    return true;
  }
  return IMAGE_EXT.test(name.trim());
}

export function clampSlides(n: number): number {
  if (!Number.isFinite(n)) {
    return 2;
  }
  return Math.min(10, Math.max(2, Math.round(n)));
}

export function clampRows(n: number): number {
  if (!Number.isFinite(n)) {
    return 1;
  }
  return Math.min(6, Math.max(1, Math.round(n)));
}

export function clampCols(n: number): number {
  return clampRows(n);
}

function aspectRatio(aspect: TileAspect): number | null {
  if (aspect === "1:1") {
    return 1;
  }
  if (aspect === "4:5") {
    return 4 / 5;
  }
  return null;
}

/** Center-crop a cell to the target aspect; stays inside the cell. */
export function centerCropToAspect(cell: TileRect, aspect: TileAspect): TileRect {
  const ratio = aspectRatio(aspect);
  if (ratio === null) {
    return { ...cell };
  }
  const cellRatio = cell.sw / cell.sh;
  let sw = cell.sw;
  let sh = cell.sh;
  if (cellRatio > ratio) {
    // too wide
    sw = Math.max(1, Math.round(cell.sh * ratio));
    sh = cell.sh;
  } else {
    // too tall
    sh = Math.max(1, Math.round(cell.sw / ratio));
    sw = cell.sw;
  }
  const sx = cell.sx + Math.floor((cell.sw - sw) / 2);
  const sy = cell.sy + Math.floor((cell.sh - sh) / 2);
  return { sx, sy, sw, sh };
}

function splitAxis(length: number, parts: number): number[] {
  const sizes: number[] = [];
  let cursor = 0;
  for (let i = 0; i < parts; i += 1) {
    const end = Math.round(((i + 1) * length) / parts);
    sizes.push(end - cursor);
    cursor = end;
  }
  return sizes;
}

export function computeTiles(options: ComputeTilesOptions): TileRect[] {
  const { width, height, mode, aspect } = options;
  if (!(width > 0) || !(height > 0)) {
    throw new Error("Image dimensions must be positive.");
  }

  const cells: TileRect[] = [];

  if (mode === "carousel") {
    const slides = clampSlides(options.slides ?? 2);
    if (width >= height) {
      const widths = splitAxis(width, slides);
      let x = 0;
      for (const w of widths) {
        cells.push({ sx: x, sy: 0, sw: w, sh: height });
        x += w;
      }
    } else {
      const heights = splitAxis(height, slides);
      let y = 0;
      for (const h of heights) {
        cells.push({ sx: 0, sy: y, sw: width, sh: h });
        y += h;
      }
    }
  } else {
    const rows = clampRows(options.rows ?? 3);
    const cols = clampCols(options.cols ?? 3);
    const rowHeights = splitAxis(height, rows);
    const colWidths = splitAxis(width, cols);
    let y = 0;
    for (const rh of rowHeights) {
      let x = 0;
      for (const cw of colWidths) {
        cells.push({ sx: x, sy: y, sw: cw, sh: rh });
        x += cw;
      }
      y += rh;
    }
  }

  return cells.map((cell) => centerCropToAspect(cell, aspect));
}

function padIndex(index: number): string {
  return String(index + 1).padStart(2, "0");
}

export function tileFileName(index: number, format: OutputFormat): string {
  const ext = format === "image/png" ? "png" : "jpg";
  return `slide-${padIndex(index)}.${ext}`;
}

export async function splitImage(
  file: SplitFileInput,
  options: SplitOptions,
  encode: EncodeTileFns,
): Promise<SplitResult> {
  if (!detectSplitImage(file.name, file.type)) {
    throw new Error(
      "Unsupported file. Use JPG, PNG, or WebP (convert HEIC first).",
    );
  }
  const { width, height } = await encode.getDimensions(file.source);
  const tilesRects = computeTiles({
    width,
    height,
    mode: options.mode,
    slides: options.slides,
    rows: options.rows,
    cols: options.cols,
    aspect: options.aspect,
  });
  const quality =
    options.quality !== undefined && options.quality > 0 && options.quality <= 1
      ? options.quality
      : 0.92;

  const tiles: Array<{ name: string; blob: Blob }> = [];
  for (let i = 0; i < tilesRects.length; i += 1) {
    const encoded = await encode.encodeTile(
      file.source,
      tilesRects[i]!,
      i,
      options.format,
      quality,
    );
    tiles.push({
      name: encoded.name || tileFileName(i, options.format),
      blob: encoded.blob,
    });
  }

  if (tiles.length >= 2) {
    return { tiles, zipBlob: await buildZip(tiles) };
  }
  return { tiles, singleBlob: tiles[0]?.blob };
}
