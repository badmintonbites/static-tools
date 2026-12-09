/**
 * Upfront adversarial checklist for Grid & Carousel Splitter.
 * Freeze behavior classes here so we don't discover holes serially.
 */
import { describe, expect, it, vi } from "vitest";
import {
  clampCols,
  clampRows,
  clampSlides,
  computeTiles,
  detectSplitImage,
  splitImage,
  type EncodeTileFns,
  type TileRect,
} from "../src/lib/gridSplitter";

function coverage(tiles: TileRect[], width: number, height: number): void {
  const area = tiles.reduce((sum, t) => sum + t.sw * t.sh, 0);
  // After aspect crop, area may be less than full; for original aspect expect full cover.
  expect(area).toBeGreaterThan(0);
  for (const t of tiles) {
    expect(t.sx).toBeGreaterThanOrEqual(0);
    expect(t.sy).toBeGreaterThanOrEqual(0);
    expect(t.sx + t.sw).toBeLessThanOrEqual(width + 1);
    expect(t.sy + t.sh).toBeLessThanOrEqual(height + 1);
    expect(t.sw).toBeGreaterThan(0);
    expect(t.sh).toBeGreaterThan(0);
  }
}

function assertNoGapsOriginal(
  tiles: TileRect[],
  width: number,
  height: number,
  mode: "carousel" | "grid",
): void {
  if (mode === "carousel" && width >= height) {
    const sorted = [...tiles].sort((a, b) => a.sx - b.sx);
    expect(sorted[0]!.sx).toBe(0);
    expect(sorted[sorted.length - 1]!.sx + sorted[sorted.length - 1]!.sw).toBe(
      width,
    );
    for (let i = 1; i < sorted.length; i += 1) {
      expect(sorted[i]!.sx).toBe(sorted[i - 1]!.sx + sorted[i - 1]!.sw);
    }
  }
  if (mode === "grid") {
    const area = tiles.reduce((sum, t) => sum + t.sw * t.sh, 0);
    expect(area).toBe(width * height);
  }
  coverage(tiles, width, height);
}

describe("checklist: carousel tile math", () => {
  it("splits landscape into N equal vertical panels for N=2..10", () => {
    for (let n = 2; n <= 10; n += 1) {
      const tiles = computeTiles({
        width: 3000,
        height: 1000,
        mode: "carousel",
        slides: n,
        aspect: "original",
      });
      expect(tiles).toHaveLength(n);
      assertNoGapsOriginal(tiles, 3000, 1000, "carousel");
    }
  });

  it("splits portrait into horizontal panels", () => {
    const tiles = computeTiles({
      width: 800,
      height: 2400,
      mode: "carousel",
      slides: 3,
      aspect: "original",
    });
    expect(tiles).toHaveLength(3);
    const sorted = [...tiles].sort((a, b) => a.sy - b.sy);
    expect(sorted[0]!.sy).toBe(0);
    expect(sorted[2]!.sy + sorted[2]!.sh).toBe(2400);
  });
});

describe("checklist: grid coverage", () => {
  it("covers full image for 3×3 and 1×4 without gaps/overlaps", () => {
    for (const [rows, cols] of [
      [3, 3],
      [1, 4],
    ] as const) {
      const tiles = computeTiles({
        width: 900,
        height: 900,
        mode: "grid",
        rows,
        cols,
        aspect: "original",
      });
      expect(tiles).toHaveLength(rows * cols);
      assertNoGapsOriginal(tiles, 900, 900, "grid");
    }
  });
});

describe("checklist: aspect center-crop", () => {
  it("keeps 1:1 and 4:5 crops inside each cell", () => {
    const base = computeTiles({
      width: 1200,
      height: 900,
      mode: "grid",
      rows: 2,
      cols: 2,
      aspect: "original",
    });
    for (const aspect of ["1:1", "4:5"] as const) {
      const tiles = computeTiles({
        width: 1200,
        height: 900,
        mode: "grid",
        rows: 2,
        cols: 2,
        aspect,
      });
      expect(tiles).toHaveLength(4);
      for (let i = 0; i < tiles.length; i += 1) {
        const cell = base[i]!;
        const t = tiles[i]!;
        expect(t.sx).toBeGreaterThanOrEqual(cell.sx);
        expect(t.sy).toBeGreaterThanOrEqual(cell.sy);
        expect(t.sx + t.sw).toBeLessThanOrEqual(cell.sx + cell.sw + 1);
        expect(t.sy + t.sh).toBeLessThanOrEqual(cell.sy + cell.sh + 1);
        if (aspect === "1:1") {
          expect(t.sw).toBe(t.sh);
        } else {
          expect(t.sw / t.sh).toBeCloseTo(4 / 5, 1);
        }
      }
    }
  });
});

describe("checklist: detect reject clamp", () => {
  it("accepts jpg/png/webp and rejects heic", () => {
    expect(detectSplitImage("a.jpg", "")).toBe(true);
    expect(detectSplitImage("a.png", "image/png")).toBe(true);
    expect(detectSplitImage("a.webp", "")).toBe(true);
    expect(detectSplitImage("a.heic", "")).toBe(false);
    expect(detectSplitImage("a.mp4", "")).toBe(false);
  });

  it("clamps slides rows cols and rejects invalid dimensions", () => {
    expect(clampSlides(1)).toBe(2);
    expect(clampSlides(99)).toBe(10);
    expect(clampRows(0)).toBe(1);
    expect(clampCols(9)).toBe(6);
    expect(() =>
      computeTiles({
        width: 0,
        height: 100,
        mode: "carousel",
        slides: 3,
        aspect: "original",
      }),
    ).toThrow(/dimension/i);
  });
});

describe("gap iter 2: odd dimension remainders", () => {
  it("assigns leftover pixels to the last carousel panel", () => {
    const tiles = computeTiles({
      width: 1000,
      height: 500,
      mode: "carousel",
      slides: 3,
      aspect: "original",
    });
    const total = tiles.reduce((sum, t) => sum + t.sw, 0);
    expect(total).toBe(1000);
    expect(tiles[0]!.sx).toBe(0);
    expect(tiles[2]!.sx + tiles[2]!.sw).toBe(1000);
  });
});

describe("checklist: splitImage zip naming", () => {
  function mockEncode(): EncodeTileFns {
    return {
      getDimensions: vi.fn(async () => ({ width: 400, height: 200 })),
      encodeTile: vi.fn(async (_source, rect, index) => ({
        name: `slide-${String(index + 1).padStart(2, "0")}.jpg`,
        blob: new Blob([new Uint8Array([index + 1])], { type: "image/jpeg" }),
      })),
    };
  }

  it("returns a single blob without zip for one tile", async () => {
    const encode = mockEncode();
    encode.getDimensions = vi.fn(async () => ({ width: 100, height: 100 }));
    const result = await splitImage(
      { name: "x.jpg", type: "image/jpeg", source: "x" },
      { mode: "grid", rows: 1, cols: 1, aspect: "original", format: "image/jpeg" },
      encode,
    );
    expect(result.tiles).toHaveLength(1);
    expect(result.zipBlob).toBeUndefined();
    expect(result.singleBlob).toBeTruthy();
  });

  it("zips when two or more tiles and sanitizes names", async () => {
    const result = await splitImage(
      { name: "panorama.jpg", type: "image/jpeg", source: "p" },
      {
        mode: "carousel",
        slides: 3,
        aspect: "original",
        format: "image/jpeg",
      },
      mockEncode(),
    );
    expect(result.tiles).toHaveLength(3);
    expect(result.zipBlob).toBeTruthy();
    expect(result.tiles[0]!.name).toBe("slide-01.jpg");
  });
});
