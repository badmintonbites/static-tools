import {
  buildZip,
  renameOutput,
  softLimitWarning,
} from "./imageConverter";

export {
  buildZip,
  exceedsBatchSoftLimit,
  softLimitWarning,
} from "./imageConverter";

export interface CompressFileInput {
  name: string;
  type: string;
  size: number;
  source: unknown;
}

export interface EncodeJpegOpts {
  width: number;
  height: number;
  quality: number;
  /** JPEG has no alpha — always matte with this color. */
  background: "#ffffff";
}

export interface EncodeFns {
  getDimensions(source: unknown): Promise<{ width: number; height: number }>;
  encodeJpeg(source: unknown, opts: EncodeJpegOpts): Promise<Blob>;
  /** Used for already-under-target JPEG passthrough. */
  toBlob(source: unknown): Promise<Blob>;
}

export type CompressResultItem =
  | {
      ok: true;
      name: string;
      sourceName: string;
      blob: Blob;
      bytes: number;
      quality?: number;
      scale?: number;
      passedThrough?: boolean;
    }
  | {
      ok: false;
      name: string;
      sourceName: string;
      error: string;
      bestBytes?: number;
    };

export interface CompressProgress {
  index: number;
  name: string;
  ok: boolean;
  error?: string;
  bytes?: number;
}

export interface CompressToMaxBytesOptions {
  maxBytes: number;
  encode: EncodeFns;
  onProgress?: (info: CompressProgress) => void;
  minQuality?: number;
  maxQuality?: number;
  iterations?: number;
  downscaleStep?: number;
  maxDownscales?: number;
  minLongEdge?: number;
}

export interface CompressToMaxBytesResult {
  results: CompressResultItem[];
  zipBlob?: Blob;
  warning?: string;
}

const MIN_Q = 0.2;
const MAX_Q = 0.95;
const ITERATIONS = 8;
const DOWNSCALE_STEP = 0.85;
const MAX_DOWNSCALES = 8;
const MIN_LONG_EDGE = 64;

const IMAGE_EXT = new Set([
  "jpg",
  "jpeg",
  "png",
  "webp",
  "avif",
  "heic",
  "heif",
]);

const IMAGE_MIME = new Set([
  "image/jpeg",
  "image/jpg",
  "image/pjpeg",
  "image/png",
  "image/webp",
  "image/avif",
  "image/heic",
  "image/heif",
  "image/heic-sequence",
  "image/heif-sequence",
]);

export function parseSizeToBytes(input: string): number | null {
  const raw = input.trim().toLowerCase().replace(/,/g, "");
  if (!raw) {
    return null;
  }
  const match = /^(\d+(?:\.\d+)?)\s*(b|byte|bytes|k|kb|kib|m|mb|mib|g|gb|gib)?$/.exec(
    raw,
  );
  if (!match) {
    return null;
  }
  const value = Number(match[1]);
  if (!Number.isFinite(value) || value <= 0) {
    return null;
  }
  const unit = match[2] ?? "b";
  const multipliers: Record<string, number> = {
    b: 1,
    byte: 1,
    bytes: 1,
    k: 1000,
    kb: 1000,
    kib: 1024,
    m: 1_000_000,
    mb: 1_000_000,
    mib: 1024 * 1024,
    g: 1_000_000_000,
    gb: 1_000_000_000,
    gib: 1024 * 1024 * 1024,
  };
  // Unit is always a key from the regex capture (or "b").
  const bytes = Math.floor(value * multipliers[unit]);
  return bytes > 0 ? bytes : null;
}

/** Format sizes rounding **up** so a label never understates the true byte count. */
export function formatBytes(bytes: number): string {
  if (bytes < 1000) {
    return `${bytes} B`;
  }
  if (bytes < 1_000_000) {
    const decimals = bytes < 10_000 ? 1 : 0;
    const factor = 10 ** decimals;
    const kb = Math.ceil((bytes / 1000) * factor) / factor;
    return `${kb.toFixed(decimals)} KB`;
  }
  if (bytes < 1_000_000_000) {
    const decimals = bytes < 10_000_000 ? 2 : 1;
    const factor = 10 ** decimals;
    const mb = Math.ceil((bytes / 1_000_000) * factor) / factor;
    return `${mb.toFixed(decimals)} MB`;
  }
  const gb = Math.ceil((bytes / 1_000_000_000) * 100) / 100;
  return `${gb.toFixed(2)} GB`;
}

export function detectCompressibleImage(
  name: string,
  type: string,
): boolean {
  const mime = type.trim().toLowerCase().split(";", 1)[0].trim();
  if (mime && IMAGE_MIME.has(mime)) {
    return true;
  }
  const base = name.trim();
  const dot = base.lastIndexOf(".");
  if (dot < 0 || dot === base.length - 1) {
    return false;
  }
  return IMAGE_EXT.has(base.slice(dot + 1).toLowerCase());
}

export function isJpegInput(name: string, type: string): boolean {
  const mime = type.trim().toLowerCase().split(";", 1)[0].trim();
  if (mime === "image/jpeg" || mime === "image/jpg" || mime === "image/pjpeg") {
    return true;
  }
  const parts = name.trim().toLowerCase().split(".");
  const ext = parts.length > 1 ? parts[parts.length - 1] : "";
  return ext === "jpg" || ext === "jpeg";
}

function errorMessage(err: unknown): string {
  if (err instanceof Error) {
    return err.message || "Compression failed";
  }
  if (typeof err === "string") {
    return err;
  }
  return "Compression failed";
}

interface FitResult {
  blob: Blob;
  quality: number;
  scale: number;
}

async function fitAtScale(
  source: unknown,
  encode: EncodeFns,
  width: number,
  height: number,
  maxBytes: number,
  minQ: number,
  maxQ: number,
  iterations: number,
  scale: number,
): Promise<{ best: FitResult | null; smallest: FitResult }> {
  const background = "#ffffff" as const;
  const atMax = await encode.encodeJpeg(source, {
    width,
    height,
    quality: maxQ,
    background,
  });
  let smallest: FitResult = { blob: atMax, quality: maxQ, scale };
  if (atMax.size <= maxBytes) {
    return {
      best: { blob: atMax, quality: maxQ, scale },
      smallest,
    };
  }

  let lo = minQ;
  let hi = maxQ;
  let best: FitResult | null = null;

  for (let i = 0; i < iterations; i += 1) {
    const mid = (lo + hi) / 2;
    const blob = await encode.encodeJpeg(source, {
      width,
      height,
      quality: mid,
      background,
    });
    if (blob.size < smallest.blob.size) {
      smallest = { blob, quality: mid, scale };
    }
    if (blob.size <= maxBytes) {
      best = { blob, quality: mid, scale };
      lo = mid;
    } else {
      hi = mid;
    }
  }

  return { best, smallest };
}

export async function compressOne(
  input: CompressFileInput,
  maxBytes: number,
  encode: EncodeFns,
  opts?: {
    minQuality?: number;
    maxQuality?: number;
    iterations?: number;
    downscaleStep?: number;
    maxDownscales?: number;
    minLongEdge?: number;
  },
): Promise<CompressResultItem> {
  const sourceName = input.name || "file";
  if (!detectCompressibleImage(input.name, input.type)) {
    return {
      ok: false,
      name: sourceName,
      sourceName,
      error: "Unsupported file type. Use JPEG, PNG, WebP, AVIF, or HEIC.",
    };
  }
  if (maxBytes <= 0) {
    return {
      ok: false,
      name: sourceName,
      sourceName,
      error: "Target size must be greater than zero.",
    };
  }

  if (isJpegInput(input.name, input.type) && input.size <= maxBytes) {
    const blob = await encode.toBlob(input.source);
    return {
      ok: true,
      name: renameOutput(sourceName, "image/jpeg", new Set()),
      sourceName,
      blob,
      bytes: blob.size,
      passedThrough: true,
      quality: undefined,
      scale: 1,
    };
  }

  const minQ = opts?.minQuality ?? MIN_Q;
  const maxQ = opts?.maxQuality ?? MAX_Q;
  const iterations = opts?.iterations ?? ITERATIONS;
  const downscaleStep = opts?.downscaleStep ?? DOWNSCALE_STEP;
  const maxDownscales = opts?.maxDownscales ?? MAX_DOWNSCALES;
  const minLongEdge = opts?.minLongEdge ?? MIN_LONG_EDGE;

  try {
    const dims = await encode.getDimensions(input.source);
    let width = dims.width;
    let height = dims.height;
    if (width < 1 || height < 1) {
      return {
        ok: false,
        name: sourceName,
        sourceName,
        error: "Could not read image dimensions.",
      };
    }

    let scale = 1;
    let overallSmallest: FitResult | null = null;

    for (let pass = 0; pass <= maxDownscales; pass += 1) {
      const w = Math.max(1, Math.round(width * scale));
      const h = Math.max(1, Math.round(height * scale));
      const { best, smallest } = await fitAtScale(
        input.source,
        encode,
        w,
        h,
        maxBytes,
        minQ,
        maxQ,
        iterations,
        scale,
      );
      if (
        !overallSmallest ||
        smallest.blob.size < overallSmallest.blob.size
      ) {
        overallSmallest = smallest;
      }
      if (best) {
        return {
          ok: true,
          name: renameOutput(sourceName, "image/jpeg", new Set()),
          sourceName,
          blob: best.blob,
          bytes: best.blob.size,
          quality: best.quality,
          scale: best.scale,
        };
      }

      const longEdge = Math.max(w, h);
      if (longEdge <= minLongEdge) {
        break;
      }
      const nextScale = scale * downscaleStep;
      const nextLong = Math.max(
        Math.round(width * nextScale),
        Math.round(height * nextScale),
      );
      if (nextLong < minLongEdge && longEdge > minLongEdge) {
        // Snap to min long edge once, then stop next round.
        const factor = minLongEdge / longEdge;
        scale = scale * factor;
      } else {
        scale = nextScale;
      }
    }

    // overallSmallest is set on the first downscale pass.
    const smallest = overallSmallest as FitResult;
    return {
      ok: false,
      name: sourceName,
      sourceName,
      error: `Could not reach ${formatBytes(maxBytes)} (best ${formatBytes(smallest.blob.size)}).`,
      bestBytes: smallest.blob.size,
    };
  } catch (err) {
    return {
      ok: false,
      name: sourceName,
      sourceName,
      error: errorMessage(err),
    };
  }
}

export async function compressToMaxBytes(
  files: CompressFileInput[],
  opts: CompressToMaxBytesOptions,
): Promise<CompressToMaxBytesResult> {
  const usedNames = new Set<string>();
  const results: CompressResultItem[] = [];
  const successes: Array<{ name: string; blob: Blob }> = [];
  const warning = softLimitWarning(files) ?? undefined;

  for (let index = 0; index < files.length; index += 1) {
    const input = files[index];
    const item = await compressOne(input, opts.maxBytes, opts.encode, opts);
    if (item.ok) {
      // Re-assign collision-safe name across the batch.
      const safeName = renameOutput(input.name || "file", "image/jpeg", usedNames);
      const finalItem: CompressResultItem = { ...item, name: safeName };
      results.push(finalItem);
      successes.push({ name: safeName, blob: item.blob });
      opts.onProgress?.({
        index,
        name: safeName,
        ok: true,
        bytes: item.bytes,
      });
    } else {
      results.push(item);
      opts.onProgress?.({
        index,
        name: item.name,
        ok: false,
        error: item.error,
        bytes: item.bestBytes,
      });
    }
  }

  let zipBlob: Blob | undefined;
  if (successes.length >= 2) {
    zipBlob = await buildZip(successes);
  }

  return { results, zipBlob, warning };
}
