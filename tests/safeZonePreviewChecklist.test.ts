/**
 * Upfront adversarial checklist for Social Media Safe-Zone Overlay Previewer.
 * Freeze behavior classes here so we don't discover holes serially.
 */
import { describe, expect, it, vi } from "vitest";
import {
  composePreviewPng,
  containRect,
  detectMediaKind,
  getPlatformOverlay,
  isRegionInUnitSquare,
  listPlatforms,
  type ComposeFns,
  type PlatformId,
} from "../src/lib/safeZonePreview";

describe("checklist: platforms and regions in bounds", () => {
  it("exposes tiktok, reels, and shorts", () => {
    expect(listPlatforms()).toEqual(["tiktok", "reels", "shorts"]);
  });

  it("returns finite regions inside the unit square for every platform", () => {
    for (const platform of listPlatforms()) {
      const regions = getPlatformOverlay(platform);
      expect(regions.length).toBeGreaterThanOrEqual(3);
      for (const region of regions) {
        expect(Number.isFinite(region.x)).toBe(true);
        expect(Number.isFinite(region.y)).toBe(true);
        expect(Number.isFinite(region.w)).toBe(true);
        expect(Number.isFinite(region.h)).toBe(true);
        expect(isRegionInUnitSquare(region)).toBe(true);
        expect(region.label.length).toBeGreaterThan(0);
        expect(region.id.length).toBeGreaterThan(0);
      }
    }
  });

  it("keeps stable region ids across platforms with platform-specific labels", () => {
    const tiktok = getPlatformOverlay("tiktok");
    const reels = getPlatformOverlay("reels");
    const shorts = getPlatformOverlay("shorts");
    expect(tiktok.map((r) => r.id).sort()).toEqual(
      reels.map((r) => r.id).sort(),
    );
    expect(tiktok.map((r) => r.id).sort()).toEqual(
      shorts.map((r) => r.id).sort(),
    );
    expect(tiktok.find((r) => r.id === "bottom")?.label).toMatch(/caption/i);
    expect(reels.find((r) => r.id === "right")?.label).toMatch(/action|like/i);
    expect(shorts.find((r) => r.id === "top")?.label).toMatch(/title|channel|status/i);
  });
});

describe("checklist: media kind detect", () => {
  it("detects common stills and videos", () => {
    expect(detectMediaKind("a.jpg", "")).toBe("image");
    expect(detectMediaKind("a.JPEG", "image/jpeg")).toBe("image");
    expect(detectMediaKind("a.png", "")).toBe("image");
    expect(detectMediaKind("a.webp", "")).toBe("image");
    expect(detectMediaKind("a.gif", "")).toBe("image");
    expect(detectMediaKind("clip.mp4", "")).toBe("video");
    expect(detectMediaKind("clip.webm", "video/webm")).toBe("video");
    expect(detectMediaKind("clip.mov", "")).toBe("video");
  });

  it("rejects non-media", () => {
    expect(detectMediaKind("subs.srt", "")).toBeNull();
    expect(detectMediaKind("notes.txt", "text/plain")).toBeNull();
    expect(detectMediaKind("", "")).toBeNull();
  });

  it("rejects SVG (scriptable) by mime and extension", () => {
    expect(detectMediaKind("icon.svg", "")).toBeNull();
    expect(detectMediaKind("icon.svg", "image/svg+xml")).toBeNull();
    expect(detectMediaKind("x", "image/svg+xml")).toBeNull();
  });
});

describe("checklist: compose preview png", () => {
  function mockCompose(drawn: string[]): ComposeFns {
    return {
      createCanvas: (w, h) => ({ width: w, height: h, tag: "canvas" }),
      drawMedia: async (ctx, canvas) => {
        drawn.push(`media:${canvas.width}x${canvas.height}`);
        ctx._media = true;
      },
      fillRegion: (ctx, region, px) => {
        drawn.push(`fill:${region.id}:${px.x},${px.y},${px.w},${px.h}`);
        ctx._fill = true;
      },
      strokeLabel: (ctx, region, px) => {
        drawn.push(`label:${region.id}:${region.label}`);
        ctx._label = true;
      },
      toPngBlob: async () => new Blob([new Uint8Array([1, 2, 3])], { type: "image/png" }),
    };
  }

  it("composites overlays when showOverlays is true", async () => {
    const drawn: string[] = [];
    const blob = await composePreviewPng(
      {
        width: 1080,
        height: 1920,
        platform: "tiktok",
        showOverlays: true,
      },
      mockCompose(drawn),
    );
    expect(blob.type).toBe("image/png");
    expect(drawn.some((d) => d.startsWith("media:"))).toBe(true);
    expect(drawn.filter((d) => d.startsWith("fill:")).length).toBeGreaterThanOrEqual(3);
    expect(drawn.filter((d) => d.startsWith("label:")).length).toBeGreaterThanOrEqual(3);
  });

  it("skips overlay drawing when showOverlays is false", async () => {
    const drawn: string[] = [];
    await composePreviewPng(
      {
        width: 1080,
        height: 1920,
        platform: "reels",
        showOverlays: false,
      },
      mockCompose(drawn),
    );
    expect(drawn.some((d) => d.startsWith("media:"))).toBe(true);
    expect(drawn.some((d) => d.startsWith("fill:"))).toBe(false);
  });

  it("rejects non-positive canvas sizes", async () => {
    await expect(
      composePreviewPng(
        { width: 0, height: 100, platform: "shorts", showOverlays: true },
        mockCompose([]),
      ),
    ).rejects.toThrow(/size/i);
  });
});

describe("checklist: unknown platform guard", () => {
  it("throws on invalid platform id", () => {
    expect(() => getPlatformOverlay("myspace" as PlatformId)).toThrow(/platform/i);
  });
});

describe("gap iter 2: letterbox containRect", () => {
  it("centers landscape media in a 9:16 frame", () => {
    const box = containRect(1920, 1080, 1080, 1920);
    expect(box.w).toBeCloseTo(1080);
    expect(box.h).toBeCloseTo(607.5);
    expect(box.x).toBeCloseTo(0);
    expect(box.y).toBeCloseTo((1920 - 607.5) / 2);
  });

  it("handles non-positive media by filling the frame origin", () => {
    expect(containRect(0, 10, 100, 200)).toEqual({ x: 0, y: 0, w: 100, h: 200 });
  });
});
