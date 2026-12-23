import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { defineConfig, type Plugin } from "vite";

const localeEntries = JSON.parse(
  readFileSync(resolve(__dirname, "locale-entries.json"), "utf8"),
) as Record<string, string>;

const CRITICAL_CSS = `    <style id="critical-css">
      :root { color-scheme: light dark; }
      html, body { margin: 0; min-height: 100%; }
      body {
        font-family: -apple-system, BlinkMacSystemFont, "SF Pro Text", "Segoe UI", sans-serif;
        color: #1d1d1f;
        background: #fbfbfd;
      }
      @media (prefers-color-scheme: dark) {
        body { color: #f5f5f7; background: #000; }
      }
    </style>`;

const DEV_CSS_LINK =
  '    <link rel="stylesheet" href="/src/styles/main.css" />';

function injectAfterViewport(html: string, snippet: string): string {
  if (/<meta\b[^>]*name=["']viewport["'][^>]*>/i.test(html)) {
    return html.replace(
      /(<meta\b[^>]*name=["']viewport["'][^>]*>)/i,
      `$1\n${snippet}`,
    );
  }
  if (/<meta\b[^>]*charset=[^>]*>/i.test(html)) {
    return html.replace(/(<meta\b[^>]*charset=[^>]*>)/i, `$1\n${snippet}`);
  }
  return html.replace(/<head([^>]*)>/i, `<head$1>\n${snippet}`);
}

/** Avoid FOUC: CSS via JS modules paints late in Vite serve; production CSS was injected after scripts. */
function noFoucCss(): Plugin[] {
  return [
    {
      name: "localpaste-critical-css",
      transformIndexHtml: {
        order: "pre",
        handler(html, ctx) {
          if (ctx.path.includes("/mocks/")) return html;
          if (html.includes('id="critical-css"')) return html;
          return injectAfterViewport(html, CRITICAL_CSS);
        },
      },
    },
    {
      name: "localpaste-dev-css-link",
      apply: "serve",
      transformIndexHtml: {
        order: "pre",
        handler(html, ctx) {
          if (ctx.path.includes("/mocks/")) return html;
          if (html.includes("/src/styles/main.css")) return html;
          return html.replace(
            /(<style id="critical-css">[\s\S]*?<\/style>)/i,
            `$1\n${DEV_CSS_LINK}`,
          );
        },
      },
    },
    {
      name: "localpaste-prod-css-first",
      apply: "build",
      transformIndexHtml: {
        order: "post",
        handler(html, ctx) {
          if (ctx.path.includes("/mocks/")) return html;
          // Drop any leftover /src CSS links (not emitted to dist).
          let next = html.replace(
            /\s*<link\b[^>]*href="\/src\/styles\/main\.css"[^>]*>/gi,
            "",
          );
          const styles = [
            ...next.matchAll(/<link\b[^>]*rel="stylesheet"[^>]*>/gi),
          ].map((m) => m[0]);
          if (!styles.length) return next;
          for (const tag of styles) {
            next = next.replace(tag, "");
          }
          const unique = [...new Set(styles)];
          const block = unique.join("\n    ");
          if (/<style id="critical-css">[\s\S]*?<\/style>/i.test(next)) {
            return next.replace(
              /(<style id="critical-css">[\s\S]*?<\/style>)/i,
              `$1\n    ${block}`,
            );
          }
          return injectAfterViewport(next, `    ${block}`);
        },
      },
    },
  ];
}

export default defineConfig({
  plugins: noFoucCss(),
  build: {
    rollupOptions: {
      input: localeEntries,
    },
  },
});
