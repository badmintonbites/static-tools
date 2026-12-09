/**
 * Upfront adversarial checklist for Strict File-Size Compressor.
 * Freeze behavior classes here so we don't discover holes serially.
 * Encoders are mocked — no canvas/WASM in Vitest.
 */
import { describe, expect, it, vi } from "vitest";
import {
  compressOne,
  compressToMaxBytes,
  detectCompressibleImage,
  formatBytes,
  isJpegInput,
  parseSizeToBytes,
  type CompressFileInput,
  type EncodeFns,
} from "../src/lib/sizeCompressor";

function file(
  name: string,
  type: string,
  size: number,
  source: unknown = name,
): CompressFileInput {
  return { name, type, size, source };
}

/** Deterministic size model: bytes ≈ pixels * quality * factor (+ header). */
function mockEncode(
  baseWidth = 1000,
  baseHeight = 1000,
  factor = 0.5,
): EncodeFns {
  return {
    getDimensions: vi.fn(async () => ({
      width: baseWidth,
      height: baseHeight,
    })),
    encodeJpeg: vi.fn(async (_source, opts) => {
      expect(opts.background).toBe("#ffffff");
      const pixels = opts.width * opts.height;
      const size = Math.max(
        1,
        Math.floor(pixels * opts.quality * factor + 100),
      );
      return new Blob([new Uint8Array(size)]);
    }),
    toBlob: vi.fn(async (source) => {
      if (source instanceof Blob) {
        return source;
      }
      return new Blob([new Uint8Array(Number(source) || 1)]);
    }),
  };
}

describe("checklist: parse size targets", () => {
  it("parses MB/KB/bytes with SI units", () => {
    expect(parseSizeToBytes("1.9 MB")).toBe(1_900_000);
    expect(parseSizeToBytes("1.9MB")).toBe(1_900_000);
    expect(parseSizeToBytes("500kb")).toBe(500_000);
    expect(parseSizeToBytes("500 KB")).toBe(500_000);
    expect(parseSizeToBytes("1900000")).toBe(1_900_000);
    expect(parseSizeToBytes("2000KB")).toBe(2_000_000);
  });

  it("rejects empty zero and garbage", () => {
    expect(parseSizeToBytes("")).toBeNull();
    expect(parseSizeToBytes("0")).toBeNull();
    expect(parseSizeToBytes("0 MB")).toBeNull();
    expect(parseSizeToBytes("abc")).toBeNull();
    expect(parseSizeToBytes("-2 MB")).toBeNull();
  });
});

describe("checklist: accept reject images", () => {
  it("accepts jpeg png webp avif heic", () => {
    expect(detectCompressibleImage("a.jpg", "")).toBe(true);
    expect(detectCompressibleImage("a.jpeg", "image/jpeg")).toBe(true);
    expect(detectCompressibleImage("a.png", "")).toBe(true);
    expect(detectCompressibleImage("a.webp", "")).toBe(true);
    expect(detectCompressibleImage("a.avif", "")).toBe(true);
    expect(detectCompressibleImage("a.heic", "")).toBe(true);
    expect(detectCompressibleImage("x", "image/heic-sequence")).toBe(true);
  });

  it("rejects pdf and empty", () => {
    expect(detectCompressibleImage("a.pdf", "")).toBe(false);
    expect(detectCompressibleImage("", "")).toBe(false);
    expect(isJpegInput("a.jpg", "")).toBe(true);
    expect(isJpegInput("a.png", "")).toBe(false);
  });
});

describe("checklist: already under target JPEG passthrough", () => {
  it("returns the original JPEG when already ≤ target", async () => {
    const original = new Blob([new Uint8Array(500)]);
    const encode = mockEncode();
    const result = await compressOne(
      file("photo.jpg", "image/jpeg", 500, original),
      1000,
      encode,
    );
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.passedThrough).toBe(true);
      expect(result.bytes).toBe(500);
      expect(result.blob).toBe(original);
    }
    expect(encode.encodeJpeg).not.toHaveBeenCalled();
  });
});

describe("checklist: binary search keeps largest fit", () => {
  it("returns a blob ≤ target and prefers higher quality when possible", async () => {
    // 1000*1000*q*0.5+100 — at q=0.95 ≈ 475100; target 200000 needs lower q
    const encode = mockEncode(1000, 1000, 0.5);
    const result = await compressOne(
      file("big.png", "image/png", 5_000_000, "src"),
      200_000,
      encode,
    );
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.bytes).toBeLessThanOrEqual(200_000);
      expect(result.name).toBe("big.jpg");
      expect(result.quality).toBeGreaterThan(0.2);
      expect(result.passedThrough).toBeFalsy();
    }
  });
});

describe("checklist: downscale when quality floor still over", () => {
  it("downscales until the target fits", async () => {
    // Huge factor so even minQ at full res exceeds a modest target
    const encode = mockEncode(2000, 2000, 2);
    const result = await compressOne(
      file("huge.png", "image/png", 20_000_000, "src"),
      50_000,
      encode,
      { maxDownscales: 16, minLongEdge: 32 },
    );
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.bytes).toBeLessThanOrEqual(50_000);
      expect(result.scale).toBeLessThan(1);
    }
  });
});

describe("checklist: impossible tiny target", () => {
  it("fails with bestBytes when target is unreachable", async () => {
    const encode = mockEncode(800, 800, 5);
    const result = await compressOne(
      file("x.png", "image/png", 9_000_000, "src"),
      10,
      encode,
      { minLongEdge: 64, maxDownscales: 3 },
    );
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.bestBytes).toBeGreaterThan(0);
      expect(result.error).toMatch(/Could not reach/i);
    }
  });
});

describe("checklist: batch isolation zip naming progress", () => {
  it("continues after one failure and zips only on ≥2 successes", async () => {
    const encode = mockEncode(100, 100, 0.1);
    const failing: EncodeFns = {
      ...encode,
      getDimensions: async (source) => {
        if (source === "bad") {
          throw new Error("decode boom");
        }
        return encode.getDimensions(source);
      },
    };
    const result = await compressToMaxBytes(
      [
        file("a.png", "image/png", 1000, "bad"),
        file("b.png", "image/png", 1000, "ok1"),
        file("c.png", "image/png", 1000, "ok2"),
      ],
      { maxBytes: 50_000, encode: failing },
    );
    expect(result.results[0].ok).toBe(false);
    expect(result.results[1].ok).toBe(true);
    expect(result.results[2].ok).toBe(true);
    expect(result.zipBlob).toBeDefined();
  });

  it("omits zip for zero or one success and fires progress", async () => {
    const encode = mockEncode(50, 50, 0.1);
    const seen: string[] = [];
    const none = await compressToMaxBytes([], {
      maxBytes: 1000,
      encode,
    });
    expect(none.results).toEqual([]);
    expect(none.zipBlob).toBeUndefined();

    const one = await compressToMaxBytes(
      [file("solo.webp", "image/webp", 100, "s")],
      {
        maxBytes: 50_000,
        encode,
        onProgress: (p) => seen.push(`${p.index}:${p.ok}`),
      },
    );
    expect(one.results).toHaveLength(1);
    expect(one.zipBlob).toBeUndefined();
    expect(seen).toEqual(["0:true"]);
  });

  it("renames collisions to photo-2.jpg", async () => {
    const encode = mockEncode(40, 40, 0.1);
    const result = await compressToMaxBytes(
      [
        file("photo.png", "image/png", 100, "a"),
        file("photo.webp", "image/webp", 100, "b"),
      ],
      { maxBytes: 50_000, encode },
    );
    expect(result.results.map((r) => (r.ok ? r.name : r.name))).toEqual([
      "photo.jpg",
      "photo-2.jpg",
    ]);
  });
});

describe("checklist: format helpers", () => {
  it("formats bytes without rounding under the true size", () => {
    expect(formatBytes(500)).toBe("500 B");
    expect(formatBytes(1500)).toMatch(/KB/);
    expect(formatBytes(1_900_000)).toMatch(/MB/);
  });
});

describe("checklist: floor-zero targets and png re-encode (iter3)", () => {
  it("rejects sizes that floor to zero bytes", () => {
    expect(parseSizeToBytes("0.0004 KB")).toBeNull();
  });

  it("re-encodes non-JPEG files even when already under the target", async () => {
    const encode: EncodeFns = {
      getDimensions: async () => ({ width: 20, height: 20 }),
      encodeJpeg: async () => new Blob([new Uint8Array(30)]),
      toBlob: async () => new Blob([new Uint8Array(10)]),
    };
    const result = await compressOne(
      file("a.png", "image/png", 10, 1),
      1000,
      encode,
    );
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.passedThrough).toBeFalsy();
      expect(result.name).toBe("a.jpg");
    }
  });
});

describe("checklist: ceil display and oversize JPEG (iter2)", () => {
  it("never rounds displayed MB down past the true byte count", () => {
    expect(formatBytes(1_900_001)).not.toBe("1.90 MB");
    expect(formatBytes(1_900_001)).toBe("1.91 MB");
  });

  it("compresses JPEGs that exceed the target instead of passing through", async () => {
    const encodeJpeg = vi.fn(
      async (
        _s: unknown,
        opts: { width: number; height: number; quality: number },
      ) =>
        new Blob([
          new Uint8Array(
            Math.max(
              1,
              Math.floor(opts.width * opts.height * opts.quality * 0.08 + 50),
            ),
          ),
        ]),
    );
    const encode: EncodeFns = {
      getDimensions: async () => ({ width: 100, height: 100 }),
      encodeJpeg,
      toBlob: async () => new Blob([new Uint8Array(5000)]),
    };
    const result = await compressOne(
      file("big.jpg", "image/jpeg", 5000, "x"),
      800,
      encode,
    );
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.passedThrough).toBeFalsy();
      expect(result.bytes).toBeLessThanOrEqual(800);
    }
    expect(encodeJpeg).toHaveBeenCalled();
  });

  it("parses comma thousands separators", () => {
    expect(parseSizeToBytes("1,900,000")).toBe(1_900_000);
  });
});
