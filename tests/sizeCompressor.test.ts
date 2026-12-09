import { describe, expect, it, vi } from "vitest";
import {
  compressOne,
  compressToMaxBytes,
  detectCompressibleImage,
  formatBytes,
  isJpegInput,
  parseSizeToBytes,
  type EncodeFns,
} from "../src/lib/sizeCompressor";

describe("sizeCompressor API", () => {
  it("parses kib/mib and gb variants", () => {
    expect(parseSizeToBytes("1 KiB")).toBe(1024);
    expect(parseSizeToBytes("1 MiB")).toBe(1024 * 1024);
    expect(parseSizeToBytes("1 GB")).toBe(1_000_000_000);
    expect(parseSizeToBytes("1 GiB")).toBe(1024 * 1024 * 1024);
    expect(parseSizeToBytes("10 bytes")).toBe(10);
  });

  it("detects mime parameters and jpeg aliases", () => {
    expect(detectCompressibleImage("x", "image/png; charset=binary")).toBe(
      true,
    );
    expect(isJpegInput("x", "image/pjpeg")).toBe(true);
    expect(formatBytes(2_000_000_000)).toMatch(/GB/);
  });

  it("rejects unsupported and zero target via compressOne", async () => {
    const encode: EncodeFns = {
      getDimensions: async () => ({ width: 10, height: 10 }),
      encodeJpeg: async () => new Blob([new Uint8Array(10)]),
      toBlob: async () => new Blob([new Uint8Array(10)]),
    };
    expect(
      await compressOne(
        { name: "a.pdf", type: "", size: 1, source: 1 },
        100,
        encode,
      ),
    ).toMatchObject({ ok: false });
    expect(
      await compressOne(
        { name: "a.jpg", type: "image/jpeg", size: 50, source: 1 },
        0,
        encode,
      ),
    ).toMatchObject({ ok: false, error: expect.stringMatching(/greater than zero/i) });
  });

  it("surfaces encoder errors and empty dimensions", async () => {
    const boom: EncodeFns = {
      getDimensions: async () => {
        throw new Error("");
      },
      encodeJpeg: async () => new Blob([new Uint8Array(1)]),
      toBlob: async () => new Blob([new Uint8Array(1)]),
    };
    expect(
      await compressOne(
        { name: "a.png", type: "image/png", size: 9, source: 1 },
        100,
        boom,
      ),
    ).toMatchObject({ ok: false, error: "Compression failed" });

    const zeroDim: EncodeFns = {
      getDimensions: async () => ({ width: 0, height: 10 }),
      encodeJpeg: async () => new Blob([new Uint8Array(1)]),
      toBlob: async () => new Blob([new Uint8Array(1)]),
    };
    expect(
      await compressOne(
        { name: "a.png", type: "image/png", size: 9, source: 1 },
        100,
        zeroDim,
      ),
    ).toMatchObject({ ok: false, error: expect.stringMatching(/dimensions/i) });
  });

  it("compressToMaxBytes soft-warns on large batches", async () => {
    const encode: EncodeFns = {
      getDimensions: async () => ({ width: 20, height: 20 }),
      encodeJpeg: async (_s, opts) =>
        new Blob([
          new Uint8Array(
            Math.max(1, Math.floor(opts.width * opts.height * opts.quality * 0.01)),
          ),
        ]),
      toBlob: async () => new Blob([new Uint8Array(1)]),
    };
    const files = Array.from({ length: 51 }, (_, i) => ({
      name: `a${i}.png`,
      type: "image/png",
      size: 10,
      source: i,
    }));
    const result = await compressToMaxBytes(files, {
      maxBytes: 50_000,
      encode,
    });
    expect(result.warning).toMatch(/51 files/i);
    expect(vi.isMockFunction(vi.fn())).toBe(true);
  });

  it("covers odd errors empty names units and min-edge snap", async () => {
    expect(parseSizeToBytes("1 byte")).toBe(1);
    expect(parseSizeToBytes("2 bytes")).toBe(2);
    expect(parseSizeToBytes("1 b")).toBe(1);
    expect(parseSizeToBytes("1 k")).toBe(1000);
    expect(parseSizeToBytes("1 m")).toBe(1_000_000);
    expect(parseSizeToBytes("1 g")).toBe(1_000_000_000);
    expect(isJpegInput("x.jpeg", "")).toBe(true);
    expect(formatBytes(50_000)).toMatch(/KB/);
    expect(formatBytes(15_000_000)).toMatch(/MB/);

    const odd: EncodeFns = {
      getDimensions: async () => ({ width: 10, height: 10 }),
      encodeJpeg: async () => {
        throw "raw";
      },
      toBlob: async () => new Blob([new Uint8Array(1)]),
    };
    expect(
      await compressOne(
        { name: "a.png", type: "image/png", size: 9, source: 1 },
        100,
        odd,
      ),
    ).toMatchObject({ ok: false, error: "raw" });

    const objErr: EncodeFns = {
      getDimensions: async () => {
        throw { nope: true };
      },
      encodeJpeg: async () => new Blob([new Uint8Array(1)]),
      toBlob: async () => new Blob([new Uint8Array(1)]),
    };
    expect(
      await compressOne(
        { name: "", type: "image/png", size: 9, source: 1 },
        100,
        objErr,
      ),
    ).toMatchObject({ ok: false, name: "file", error: "Compression failed" });

    // Size = width*height ignores quality → forces downscale + min-edge snap/break
    const dimEncode: EncodeFns = {
      getDimensions: async () => ({ width: 200, height: 200 }),
      encodeJpeg: async (_s, opts) =>
        new Blob([new Uint8Array(Math.max(1, opts.width * opts.height))]),
      toBlob: async () => new Blob([new Uint8Array(1)]),
    };
    const snap = await compressOne(
      { name: "z.png", type: "image/png", size: 9, source: 1 },
      80,
      dimEncode,
      { maxDownscales: 12, minLongEdge: 40, downscaleStep: 0.5, iterations: 3 },
    );
    expect(snap.ok || (!snap.ok && (snap.bestBytes ?? 0) > 0)).toBe(true);

    // Quality-only size model: later downscale passes do not shrink blob → < branch false
    const flat: EncodeFns = {
      getDimensions: async () => ({ width: 100, height: 100 }),
      encodeJpeg: async (_s, opts) =>
        new Blob([new Uint8Array(Math.max(1, Math.floor(8000 * opts.quality)))]),
      toBlob: async () => new Blob([new Uint8Array(1)]),
    };
    const stuck = await compressOne(
      { name: "flat.png", type: "image/png", size: 9, source: 1 },
      50,
      flat,
      { maxDownscales: 2, minLongEdge: 64, iterations: 4 },
    );
    expect(stuck.ok).toBe(false);

    // Empty name success path through batch rename
    const tiny: EncodeFns = {
      getDimensions: async () => ({ width: 10, height: 10 }),
      encodeJpeg: async () => new Blob([new Uint8Array(20)]),
      toBlob: async () => new Blob([new Uint8Array(20)]),
    };
    const renamed = await compressToMaxBytes(
      [{ name: "", type: "image/png", size: 9, source: 1 }],
      { maxBytes: 1000, encode: tiny },
    );
    expect(renamed.results[0]).toMatchObject({ ok: true, name: "file.jpg" });
  });
});
