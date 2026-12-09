import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const root = join(import.meta.dirname, "..");

describe("site catalog / origin", () => {
  it("lists every tool once with related slugs that exist", () => {
    const catalog = JSON.parse(
      readFileSync(join(root, "tools-catalog.json"), "utf8"),
    );
    const origin = JSON.parse(
      readFileSync(join(root, "site-origin.json"), "utf8"),
    );
    expect(origin.origin).toMatch(/^https:\/\//);
    const slugs = catalog.tools.map((t: { slug: string }) => t.slug);
    expect(new Set(slugs).size).toBe(slugs.length);
    expect(slugs.length).toBeGreaterThanOrEqual(26);
    for (const tool of catalog.tools) {
      for (const rel of tool.related || []) {
        expect(slugs).toContain(rel);
      }
    }
  });

  it("sitemap includes origin hub and a locale tool URL", () => {
    const origin = JSON.parse(
      readFileSync(join(root, "site-origin.json"), "utf8"),
    ).origin.replace(/\/$/, "");
    const sitemap = readFileSync(join(root, "public/sitemap.xml"), "utf8");
    expect(sitemap).toContain(`<loc>${origin}/</loc>`);
    expect(sitemap).toContain(`<loc>${origin}/de/ai-table-csv/</loc>`);
    expect(sitemap).toContain(`<loc>${origin}/privacy/</loc>`);
    const robots = readFileSync(join(root, "public/robots.txt"), "utf8");
    expect(robots).toContain(`Sitemap: ${origin}/sitemap.xml`);
  });

  it("English tool pages expose canonical and language switcher", () => {
    const html = readFileSync(
      join(root, "ai-table-csv/index.html"),
      "utf8",
    );
    expect(html).toMatch(/rel="canonical"/);
    expect(html).toMatch(/property="og:title"/);
    expect(html).toMatch(/class="lang-switcher"/);
    expect(html).toMatch(/hreflang="de"/);
    expect(html).toContain("https://tools.example.com/ai-table-csv/");
  });
});
