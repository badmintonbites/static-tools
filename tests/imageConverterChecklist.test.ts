/**
 * Upfront adversarial checklist for Bulk HEIC/WebP/AVIF Converter.
 * Freeze behavior classes here so we don't discover holes serially.
 * Decoders are mocked — no WASM in Vitest.
 */
import { describe, expect, it, vi } from "vitest";
import {
  buildZip,
  clampQuality,
  convertImages,
  detectInputKind,
  exceedsBatchSoftLimit,
  renameOutput,
  softLimitWarning,
  type ConvertFileInput,
  type DecodeFns,
  type OutputFormat,
} from "../src/lib/imageConverter";

function file(
  name: string,
  type: string,
  size = 100,
  source: unknown = name,
): ConvertFileInput {
  return { name, type, size, source };
}

function mockDecode(blobText = "ok"): DecodeFns {
  const blob = new Blob([blobText], { type: "application/octet-stream" });
  return {
    decodeHeic: vi.fn(async () => blob),
    decodeRaster: vi.fn(async () => blob),
  };
}

describe("checklist: accept reject by extension and MIME", () => {
  it("accepts heic/heif/webp/avif by extension or MIME", () => {
    expect(detectInputKind("a.heic", "")).toBe("heic");
    expect(detectInputKind("a.HEIF", "")).toBe("heic");
    expect(detectInputKind("a.webp", "")).toBe("webp");
    expect(detectInputKind("a.avif", "")).toBe("avif");
    expect(detectInputKind("noext", "image/heic")).toBe("heic");
    expect(detectInputKind("noext", "image/heif")).toBe("heic");
    expect(detectInputKind("noext", "image/webp")).toBe("webp");
    expect(detectInputKind("noext", "image/avif")).toBe("avif");
  });

  it("rejects jpeg/png/pdf/empty names", () => {
    expect(detectInputKind("a.jpg", "image/jpeg")).toBeNull();
    expect(detectInputKind("a.png", "image/png")).toBeNull();
    expect(detectInputKind("a.pdf", "application/pdf")).toBeNull();
    expect(detectInputKind("", "")).toBeNull();
  });
});

describe("checklist: rename collisions and quality", () => {
  it("renames extensions and suffixes collisions", () => {
    const used = new Set<string>();
    expect(renameOutput("photo.heic", "image/jpeg", used)).toBe("photo.jpg");
    expect(renameOutput("photo.heic", "image/jpeg", used)).toBe("photo-2.jpg");
    expect(renameOutput("photo.heic", "image/png", used)).toBe("photo.png");
    expect(renameOutput("photo.heic", "image/png", used)).toBe("photo-2.png");
  });

  it("clamps JPEG quality to 0–1 with default 0.92", () => {
    expect(clampQuality(undefined)).toBe(0.92);
    expect(clampQuality(1.5)).toBe(1);
    expect(clampQuality(-0.2)).toBe(0);
    expect(clampQuality(0.5)).toBe(0.5);
  });
});

describe("checklist: sequential batch isolation", () => {
  it("preserves order and continues after a single failure", async () => {
    const decode: DecodeFns = {
      decodeHeic: vi.fn(async (_s, _f, _q) => {
        throw new Error("heic boom");
      }),
      decodeRaster: vi.fn(async (source) => {
        return new Blob([String(source)], { type: "image/jpeg" });
      }),
    };
    const result = await convertImages(
      [
        file("a.heic", "image/heic"),
        file("b.webp", "image/webp", 10, "webp-bytes"),
        file("c.avif", "image/avif", 10, "avif-bytes"),
      ],
      { format: "image/jpeg", decode },
    );
    expect(result.results.map((r) => r.name)).toEqual([
      "a.heic",
      "b.jpg",
      "c.jpg",
    ]);
    expect(result.results[0]).toMatchObject({
      ok: false,
      error: expect.stringContaining("heic boom"),
    });
    expect(result.results[1]).toMatchObject({ ok: true, name: "b.jpg" });
    expect(result.results[2]).toMatchObject({ ok: true, name: "c.jpg" });
    expect(result.zipBlob).toBeDefined();
  });

  it("uses heic decoder only for heic and raster for webp/avif", async () => {
    const decode = mockDecode();
    await convertImages(
      [
        file("a.heic", ""),
        file("b.webp", ""),
        file("c.avif", ""),
      ],
      { format: "image/png", decode },
    );
    expect(decode.decodeHeic).toHaveBeenCalledTimes(1);
    expect(decode.decodeRaster).toHaveBeenCalledTimes(2);
  });
});

describe("checklist: HEIC first frame and rejected files", () => {
  it("passes format/quality into heic decode (first-frame contract)", async () => {
    const decode = mockDecode();
    await convertImages([file("live.heic", "image/heic")], {
      format: "image/png",
      quality: 0.8,
      decode,
    });
    expect(decode.decodeHeic).toHaveBeenCalledWith(
      "live.heic",
      "image/png",
      0.8,
    );
  });

  it("rejects unsupported files without calling decode", async () => {
    const decode = mockDecode();
    const result = await convertImages(
      [file("x.jpg", "image/jpeg"), file("doc.pdf", "application/pdf")],
      { format: "image/jpeg", decode },
    );
    expect(result.results.every((r) => r.ok === false)).toBe(true);
    expect(decode.decodeHeic).not.toHaveBeenCalled();
    expect(decode.decodeRaster).not.toHaveBeenCalled();
    expect(result.zipBlob).toBeUndefined();
  });
});

describe("checklist: zip single vs batch progress empty", () => {
  it("omits zip for zero or one success", async () => {
    const decode = mockDecode();
    const none = await convertImages([], { format: "image/jpeg", decode });
    expect(none.results).toEqual([]);
    expect(none.zipBlob).toBeUndefined();

    const one = await convertImages([file("a.webp", "")], {
      format: "image/jpeg",
      decode,
    });
    expect(one.results).toHaveLength(1);
    expect(one.zipBlob).toBeUndefined();
  });

  it("builds zip for two or more successes", async () => {
    const decode = mockDecode();
    const two = await convertImages(
      [file("a.webp", ""), file("b.avif", "")],
      { format: "image/jpeg", decode },
    );
    expect(two.zipBlob).toBeInstanceOf(Blob);
    expect(two.zipBlob!.size).toBeGreaterThan(0);
  });

  it("fires onProgress once per input file in order", async () => {
    const decode = mockDecode();
    const seen: string[] = [];
    await convertImages(
      [file("a.webp", ""), file("b.avif", ""), file("c.jpg", "")],
      {
        format: "image/jpeg",
        decode,
        onProgress: (info) => {
          seen.push(`${info.index}:${info.name}:${info.ok}`);
        },
      },
    );
    expect(seen).toEqual([
      "0:a.jpg:true",
      "1:b.jpg:true",
      "2:c.jpg:false",
    ]);
  });
});

describe("checklist: zip name sanitization and soft limits", () => {
  it("sanitizes unsafe zip entry names", async () => {
    const entries = [
      {
        name: "../../evil?.jpg",
        blob: new Blob(["x"], { type: "image/jpeg" }),
      },
      {
        name: "正常 照片.png",
        blob: new Blob(["y"], { type: "image/png" }),
      },
    ];
    const zip = await buildZip(entries);
    expect(zip.size).toBeGreaterThan(0);
    // rename path for convert path
    const used = new Set<string>();
    expect(renameOutput("../a\\b:c*.heic", "image/jpeg", used)).toMatch(
      /^[^.].*\.jpg$/,
    );
  });

  it("soft-warns above 50 files or 100MB total (UI confirms before run)", () => {
    expect(softLimitWarning([{ size: 10 }])).toBeNull();
    expect(softLimitWarning(Array.from({ length: 51 }, () => ({ size: 1 })))).toMatch(
      /51 files/i,
    );
    expect(softLimitWarning([{ size: 100 * 1024 * 1024 + 1 }])).toMatch(
      /100\s*MB/i,
    );
    expect(exceedsBatchSoftLimit(Array.from({ length: 51 }, () => ({ size: 1 })))).toBe(
      true,
    );
    expect(exceedsBatchSoftLimit([{ size: 10 }])).toBe(false);
  });
});

describe("checklist: output format mime", () => {
  it("requests png vs jpeg from decoders", async () => {
    const decode = mockDecode();
    await convertImages([file("a.webp", "")], {
      format: "image/png" satisfies OutputFormat,
      decode,
    });
    expect(decode.decodeRaster).toHaveBeenCalledWith(
      "a.webp",
      "image/png",
      0.92,
    );
  });
});

describe("checklist: MIME overrides and sequences (iter2)", () => {
  it("accepts heic-sequence MIME and prefers HEIC MIME over .jpg name", () => {
    expect(detectInputKind("img", "image/heic-sequence")).toBe("heic");
    expect(detectInputKind("img", "image/heif-sequence")).toBe("heic");
    expect(detectInputKind("IMG_0001.jpg", "image/heic")).toBe("heic");
  });

  it("treats collision names case-insensitively and surfaces convert warnings", async () => {
    const used = new Set<string>();
    expect(renameOutput("Photo.HEIC", "image/jpeg", used)).toBe("Photo.jpg");
    expect(renameOutput("photo.heic", "image/jpeg", used)).toBe("photo-2.jpg");
    const decode = mockDecode();
    const files = Array.from({ length: 51 }, (_, i) =>
      file(`a${i}.webp`, "image/webp", 1, i),
    );
    const result = await convertImages(files, { format: "image/jpeg", decode });
    expect(result.warning).toMatch(/51 files/i);
  });
});

describe("checklist: MIME params and zip sanitize collisions (iter3)", () => {
  it("strips MIME parameters without requiring an extension", () => {
    expect(detectInputKind("noext", "image/webp; codecs=vp8")).toBe("webp");
    expect(detectInputKind("noext", "image/heic;codecs=hevc")).toBe("heic");
    expect(detectInputKind("photo.heic.jpg", "")).toBeNull();
    expect(detectInputKind("photo.jpg.heic", "")).toBe("heic");
  });

  it("keeps distinct zip entries when basenames collide after sanitize", async () => {
    const zip = await buildZip([
      { name: "a/b.jpg", blob: new Blob(["1"]) },
      { name: "c/b.jpg", blob: new Blob(["2"]) },
    ]);
    expect(zip.size).toBeGreaterThan(40);
  });
});
