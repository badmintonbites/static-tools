import { describe, expect, it, vi } from "vitest";
import {
  centerCropToAspect,
  clampCols,
  clampRows,
  clampSlides,
  computeTiles,
  detectSplitImage,
  splitImage,
  tileFileName,
} from "../src/lib/gridSplitter";

describe("clamps non-finite", () => {
  it("falls back when NaN", () => {
    expect(clampSlides(Number.NaN)).toBe(2);
    expect(clampRows(Number.NaN)).toBe(1);
    expect(clampCols(Number.NaN)).toBe(1);
  });
});

describe("centerCropToAspect", () => {
  it("returns original copy for original aspect", () => {
    const cell = { sx: 10, sy: 20, sw: 100, sh: 80 };
    expect(centerCropToAspect(cell, "original")).toEqual(cell);
  });

  it("crops tall cells for 1:1", () => {
    const cropped = centerCropToAspect(
      { sx: 0, sy: 0, sw: 50, sh: 100 },
      "1:1",
    );
    expect(cropped.sw).toBe(50);
    expect(cropped.sh).toBe(50);
    expect(cropped.sy).toBe(25);
  });
});

describe("tileFileName", () => {
  it("uses jpg and png extensions", () => {
    expect(tileFileName(0, "image/jpeg")).toBe("slide-01.jpg");
    expect(tileFileName(9, "image/png")).toBe("slide-10.png");
  });
});

describe("detectSplitImage", () => {
  it("reads mime and extension", () => {
    expect(detectSplitImage("x", "image/webp; charset=binary")).toBe(true);
    expect(detectSplitImage("", "")).toBe(false);
  });
});

describe("computeTiles invalid height", () => {
  it("throws on non-positive height", () => {
    expect(() =>
      computeTiles({
        width: 10,
        height: -1,
        mode: "grid",
        rows: 1,
        cols: 1,
        aspect: "original",
      }),
    ).toThrow(/dimension/i);
  });
});

describe("computeTiles defaults", () => {
  it("defaults carousel slides and grid rows/cols when omitted", () => {
    expect(
      computeTiles({
        width: 200,
        height: 100,
        mode: "carousel",
        aspect: "original",
      }),
    ).toHaveLength(2);
    expect(
      computeTiles({
        width: 300,
        height: 300,
        mode: "grid",
        aspect: "original",
      }),
    ).toHaveLength(9);
  });
});

describe("splitImage errors and quality", () => {
  it("rejects unsupported types", async () => {
    await expect(
      splitImage(
        { name: "a.heic", type: "", source: null },
        { mode: "carousel", slides: 2, aspect: "original", format: "image/jpeg" },
        {
          getDimensions: vi.fn(),
          encodeTile: vi.fn(),
        },
      ),
    ).rejects.toThrow(/HEIC|Unsupported/i);
  });

  it("uses default quality when invalid", async () => {
    const encodeTile = vi.fn(async (_s, _r, index, format, quality) => {
      expect(quality).toBe(0.92);
      expect(format).toBe("image/png");
      return {
        name: "",
        blob: new Blob([new Uint8Array([1])], { type: "image/png" }),
      };
    });
    const result = await splitImage(
      { name: "a.png", type: "image/png", source: "s" },
      {
        mode: "grid",
        rows: 1,
        cols: 2,
        aspect: "original",
        format: "image/png",
        quality: 0,
      },
      {
        getDimensions: async () => ({ width: 200, height: 100 }),
        encodeTile,
      },
    );
    expect(result.tiles[0]!.name).toBe("slide-01.png");
    expect(result.zipBlob).toBeTruthy();
  });

  it("honors an explicit quality in range", async () => {
    const encodeTile = vi.fn(async (_s, _r, _i, _f, quality) => {
      expect(quality).toBe(0.8);
      return {
        name: "slide-01.jpg",
        blob: new Blob([new Uint8Array([9])], { type: "image/jpeg" }),
      };
    });
    await splitImage(
      { name: "a.jpg", type: "image/jpeg", source: "s" },
      {
        mode: "grid",
        rows: 1,
        cols: 1,
        aspect: "original",
        format: "image/jpeg",
        quality: 0.8,
      },
      {
        getDimensions: async () => ({ width: 50, height: 50 }),
        encodeTile,
      },
    );
  });
});
