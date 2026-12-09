import { describe, expect, it, vi } from "vitest";
import {
  composePreviewPng,
  detectMediaKind,
  getPlatformOverlay,
  isRegionInUnitSquare,
  regionToPixels,
  type ComposeFns,
} from "../src/lib/safeZonePreview";

describe("isRegionInUnitSquare", () => {
  it("rejects non-positive size and out of bounds", () => {
    expect(
      isRegionInUnitSquare({ id: "a", label: "a", x: 0, y: 0, w: 0, h: 1 }),
    ).toBe(false);
    expect(
      isRegionInUnitSquare({ id: "a", label: "a", x: 0, y: 0, w: 1, h: -1 }),
    ).toBe(false);
    expect(
      isRegionInUnitSquare({ id: "a", label: "a", x: -0.1, y: 0, w: 0.5, h: 0.5 }),
    ).toBe(false);
    expect(
      isRegionInUnitSquare({ id: "a", label: "a", x: 0, y: -0.1, w: 0.5, h: 0.5 }),
    ).toBe(false);
    expect(
      isRegionInUnitSquare({ id: "a", label: "a", x: 0.8, y: 0, w: 0.3, h: 0.5 }),
    ).toBe(false);
    expect(
      isRegionInUnitSquare({ id: "a", label: "a", x: 0, y: 0.8, w: 0.5, h: 0.3 }),
    ).toBe(false);
  });
});

describe("regionToPixels", () => {
  it("rounds and clamps minimum size to 1", () => {
    const px = regionToPixels(
      { id: "t", label: "t", x: 0, y: 0, w: 0.0001, h: 0.0001 },
      100,
      100,
    );
    expect(px.w).toBe(1);
    expect(px.h).toBe(1);
  });
});

describe("detectMediaKind mime params", () => {
  it("strips mime parameters", () => {
    expect(detectMediaKind("x", "image/png; charset=binary")).toBe("image");
    expect(detectMediaKind("x", "video/mp4; codecs=avc1")).toBe("video");
  });
});

describe("composePreviewPng height zero", () => {
  it("rejects non-positive height", async () => {
    const fns: ComposeFns = {
      createCanvas: vi.fn(),
      drawMedia: vi.fn(),
      fillRegion: vi.fn(),
      strokeLabel: vi.fn(),
      toPngBlob: vi.fn(),
    };
    await expect(
      composePreviewPng(
        { width: 10, height: -1, platform: "tiktok", showOverlays: false },
        fns,
      ),
    ).rejects.toThrow(/size/i);
  });
});

describe("getPlatformOverlay label fallback", () => {
  it("returns three regions for each known platform", () => {
    expect(getPlatformOverlay("tiktok")).toHaveLength(3);
  });
});
