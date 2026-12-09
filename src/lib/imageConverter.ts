import { zipSync } from "fflate";

export type OutputFormat = "image/jpeg" | "image/png";
export type InputKind = "heic" | "webp" | "avif";

export interface ConvertFileInput {
  name: string;
  type: string;
  size: number;
  /** Opaque handle passed through to the injected decoder. */
  source: unknown;
}

export interface DecodeFns {
  decodeHeic(
    source: unknown,
    format: OutputFormat,
    quality: number,
  ): Promise<Blob>;
  decodeRaster(
    source: unknown,
    format: OutputFormat,
    quality: number,
  ): Promise<Blob>;
}

export type ConvertResultItem =
  | { ok: true; name: string; blob: Blob; sourceName: string }
  | { ok: false; name: string; error: string; sourceName: string };

export interface ConvertProgress {
  index: number;
  name: string;
  ok: boolean;
  error?: string;
}

export interface ConvertImagesOptions {
  format: OutputFormat;
  quality?: number;
  decode: DecodeFns;
  onProgress?: (info: ConvertProgress) => void;
}

export interface ConvertImagesResult {
  results: ConvertResultItem[];
  zipBlob?: Blob;
  warning?: string;
}

const DEFAULT_QUALITY = 0.92;
const SOFT_FILE_COUNT = 50;
const SOFT_TOTAL_BYTES = 100 * 1024 * 1024;

const EXT_KIND: Record<string, InputKind> = {
  heic: "heic",
  heif: "heic",
  webp: "webp",
  avif: "avif",
};

const MIME_KIND: Record<string, InputKind> = {
  "image/heic": "heic",
  "image/heif": "heic",
  "image/heic-sequence": "heic",
  "image/heif-sequence": "heic",
  "image/webp": "webp",
  "image/avif": "avif",
};

export function detectInputKind(name: string, type: string): InputKind | null {
  // Strip MIME parameters (e.g. "image/webp; codecs=vp8").
  const mime = type.trim().toLowerCase().split(";", 1)[0].trim();
  if (mime && mime in MIME_KIND) {
    return MIME_KIND[mime];
  }
  const base = name.trim();
  if (!base) {
    return null;
  }
  const dot = base.lastIndexOf(".");
  if (dot < 0 || dot === base.length - 1) {
    return null;
  }
  const ext = base.slice(dot + 1).toLowerCase();
  return EXT_KIND[ext] ?? null;
}

export function outputExtension(format: OutputFormat): string {
  return format === "image/png" ? "png" : "jpg";
}

export function clampQuality(quality: number | undefined): number {
  if (quality === undefined || Number.isNaN(quality)) {
    return DEFAULT_QUALITY;
  }
  if (quality < 0) {
    return 0;
  }
  if (quality > 1) {
    return 1;
  }
  return quality;
}

/** Strip path segments and Windows-illegal ZIP entry characters. */
export function sanitizeZipEntryName(name: string): string {
  const base = name.replace(/\\/g, "/").split("/").filter(Boolean).pop() ?? "file";
  const cleaned = base.replace(/[<>:"|?*\u0000-\u001f]/g, "_").replace(/^\.+/, "");
  return cleaned || "file";
}

function stripExtension(name: string): string {
  const base = sanitizeZipEntryName(name);
  const dot = base.lastIndexOf(".");
  if (dot <= 0) {
    return base;
  }
  return base.slice(0, dot);
}

export function renameOutput(
  name: string,
  format: OutputFormat,
  used: Set<string>,
): string {
  const stem = stripExtension(name);
  const ext = outputExtension(format);
  let candidate = `${stem}.${ext}`;
  let n = 2;
  while (used.has(candidate.toLowerCase())) {
    candidate = `${stem}-${n}.${ext}`;
    n += 1;
  }
  used.add(candidate.toLowerCase());
  return candidate;
}

export function exceedsBatchSoftLimit(
  files: Array<{ size: number }>,
): boolean {
  return softLimitWarning(files) !== null;
}

export function softLimitWarning(
  files: Array<{ size: number }>,
): string | null {
  if (files.length > SOFT_FILE_COUNT) {
    return `Large batch (${files.length} files). This may be slow or memory-heavy on this device.`;
  }
  let total = 0;
  for (const f of files) {
    total += f.size;
  }
  if (total > SOFT_TOTAL_BYTES) {
    return `Large batch (over 100 MB). This may be slow or memory-heavy on this device.`;
  }
  return null;
}

function errorMessage(err: unknown): string {
  if (err instanceof Error) {
    return err.message || "Conversion failed";
  }
  if (typeof err === "string") {
    return err;
  }
  return "Conversion failed";
}

export async function buildZip(
  entries: Array<{ name: string; blob: Blob }>,
): Promise<Blob> {
  const files: Record<string, Uint8Array> = {};
  const used = new Set<string>();
  for (const entry of entries) {
    let name = sanitizeZipEntryName(entry.name);
    const lower = name.toLowerCase();
    if (used.has(lower)) {
      const dot = name.lastIndexOf(".");
      const stem = dot > 0 ? name.slice(0, dot) : name;
      const ext = dot > 0 ? name.slice(dot) : "";
      let n = 2;
      do {
        name = `${stem}-${n}${ext}`;
        n += 1;
      } while (used.has(name.toLowerCase()));
    }
    used.add(name.toLowerCase());
    files[name] = new Uint8Array(await entry.blob.arrayBuffer());
  }
  const zipped = zipSync(files, { level: 6 });
  // Copy into a plain ArrayBuffer-backed view for Blob typing across DOM libs.
  const copy = new Uint8Array(zipped.byteLength);
  copy.set(zipped);
  return new Blob([copy.buffer], { type: "application/zip" });
}

export async function convertImages(
  files: ConvertFileInput[],
  opts: ConvertImagesOptions,
): Promise<ConvertImagesResult> {
  const quality = clampQuality(opts.quality);
  const usedNames = new Set<string>();
  const results: ConvertResultItem[] = [];
  const successes: Array<{ name: string; blob: Blob }> = [];
  const warning = softLimitWarning(files) ?? undefined;

  for (let index = 0; index < files.length; index += 1) {
    const input = files[index];
    const kind = detectInputKind(input.name, input.type);
    if (!kind) {
      const item: ConvertResultItem = {
        ok: false,
        name: input.name || "file",
        sourceName: input.name || "file",
        error: "Unsupported file type. Use HEIC, HEIF, WebP, or AVIF.",
      };
      results.push(item);
      opts.onProgress?.({
        index,
        name: item.name,
        ok: false,
        error: item.error,
      });
      continue;
    }

    const outName = renameOutput(input.name, opts.format, usedNames);
    try {
      const blob =
        kind === "heic"
          ? await opts.decode.decodeHeic(input.source, opts.format, quality)
          : await opts.decode.decodeRaster(input.source, opts.format, quality);
      const item: ConvertResultItem = {
        ok: true,
        name: outName,
        sourceName: input.name,
        blob,
      };
      results.push(item);
      successes.push({ name: outName, blob });
      opts.onProgress?.({ index, name: outName, ok: true });
    } catch (err) {
      const item: ConvertResultItem = {
        ok: false,
        name: input.name,
        sourceName: input.name,
        error: errorMessage(err),
      };
      results.push(item);
      opts.onProgress?.({
        index,
        name: item.name,
        ok: false,
        error: item.error,
      });
    }
  }

  let zipBlob: Blob | undefined;
  if (successes.length >= 2) {
    zipBlob = await buildZip(successes);
  }

  return { results, zipBlob, warning };
}
