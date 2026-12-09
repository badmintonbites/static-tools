import { describe, expect, it, vi } from "vitest";
import {
  buildZip,
  clampQuality,
  convertImages,
  detectInputKind,
  outputExtension,
  renameOutput,
  sanitizeZipEntryName,
  softLimitWarning,
} from "../src/lib/imageConverter";

describe("imageConverter API", () => {
  it("maps output extensions", () => {
    expect(outputExtension("image/jpeg")).toBe("jpg");
    expect(outputExtension("image/png")).toBe("png");
  });

  it("sanitizes zip entry names", () => {
    expect(sanitizeZipEntryName("../../x")).toBe("x");
    expect(sanitizeZipEntryName("a/b\\c:d*.jpg")).toBe("c_d_.jpg");
    expect(sanitizeZipEntryName("///")).toBe("file");
    expect(sanitizeZipEntryName("...")).toBe("file");
  });

  it("convertImages surfaces decoder errors as strings", async () => {
    const result = await convertImages(
      [{ name: "a.heic", type: "", size: 1, source: 1 }],
      {
        format: "image/jpeg",
        decode: {
          decodeHeic: async () => {
            throw "raw";
          },
          decodeRaster: async () => new Blob(["x"]),
        },
      },
    );
    expect(result.results[0]).toMatchObject({
      ok: false,
      name: "a.heic",
      error: "raw",
    });
  });

  it("buildZip packs multiple entries", async () => {
    const zip = await buildZip([
      { name: "a.jpg", blob: new Blob(["aaa"]) },
      { name: "b.png", blob: new Blob(["bbb"]) },
    ]);
    expect(zip.type).toBe("application/zip");
    expect(zip.size).toBeGreaterThan(10);
  });

  it("exposes helpers used by the UI", () => {
    expect(detectInputKind("x.WEBP", "")).toBe("webp");
    expect(detectInputKind("trailing.", "")).toBeNull();
    expect(clampQuality(2)).toBe(1);
    expect(clampQuality(Number.NaN)).toBe(0.92);
    expect(renameOutput("f.avif", "image/png", new Set())).toBe("f.png");
    expect(renameOutput("noext", "image/jpeg", new Set())).toBe("noext.jpg");
    expect(renameOutput(".hidden", "image/jpeg", new Set())).toBe("hidden.jpg");
    expect(softLimitWarning([])).toBeNull();
    expect(vi.isMockFunction(vi.fn())).toBe(true);
  });

  it("handles zip collisions empty names and odd errors", async () => {
    const zip = await buildZip([
      { name: "dup.jpg", blob: new Blob(["a"]) },
      { name: "dup.jpg", blob: new Blob(["b"]) },
      { name: "dup", blob: new Blob(["c"]) },
      { name: "dup", blob: new Blob(["d"]) },
    ]);
    expect(zip.size).toBeGreaterThan(0);

    const emptyName = await convertImages(
      [{ name: "", type: "image/webp", size: 1, source: 1 }],
      {
        format: "image/jpeg",
        decode: {
          decodeHeic: async () => new Blob(["h"]),
          decodeRaster: async () => {
            throw new Error("");
          },
        },
      },
    );
    // empty name + webp MIME still accepted via MIME
    expect(emptyName.results[0]).toMatchObject({
      ok: false,
      error: "Conversion failed",
    });

    const odd = await convertImages(
      [{ name: "a.heic", type: "", size: 1, source: 1 }],
      {
        format: "image/jpeg",
        decode: {
          decodeHeic: async () => {
            throw 42;
          },
          decodeRaster: async () => new Blob(["x"]),
        },
      },
    );
    expect(odd.results[0]).toMatchObject({
      ok: false,
      error: "Conversion failed",
    });

    const rejectedEmpty = await convertImages(
      [{ name: "", type: "", size: 0, source: null }],
      {
        format: "image/jpeg",
        decode: {
          decodeHeic: async () => new Blob(["h"]),
          decodeRaster: async () => new Blob(["r"]),
        },
      },
    );
    expect(rejectedEmpty.results[0]).toMatchObject({
      ok: false,
      name: "file",
    });
  });
});
