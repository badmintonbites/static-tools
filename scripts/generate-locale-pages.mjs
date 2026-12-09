#!/usr/bin/env node
/**
 * Emit localized HTML for AI paste tools + locale hubs.
 * Also injects hreflang into English tool pages.
 */
import { mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const localesDir = join(root, "locales");
/** Absolute placeholder so Vite does not treat hreflang hrefs as local directory assets. */
const HREFLANG_ORIGIN = "https://hreflang.invalid";

const LOCALIZED_SLUGS = [
  "ai-table-csv",
  "prompt-diff",
  "email-reply-packager",
];

const ENGLISH_NAV = [
  ["ai-output-cleaner", "AI Output Cleaner", "AI Cleaner"],
  ["ai-to-docs-cleaner", "AI-to-Docs Cleaner", "Docs Paste"],
  ["hidden-char-inspector", "Hidden Char Inspector", "Hidden"],
  ["token-cost-calculator", "Token Cost Calculator", "Tokens"],
  ["ai-json-fixer", "JSON Fixer", "JSON"],
  ["citation-stripper", "Citation Stripper", "Citations"],
  ["social-post-packager", "Post Packager", "Posts"],
  ["ai-table-csv", "Table CSV", "Tables"],
  ["prompt-diff", "Prompt Diff", "Diff"],
  ["meeting-actions", "Action Items", "Actions"],
  ["email-reply-packager", "Email Packager", "Reply"],
  ["pdf-line-break-fixer", "PDF Line-Break Fixer", "PDF Breaks"],
  ["csv-sanitizer", "CSV Sanitizer", "CSV"],
  ["image-converter", "Image Converter", "Images"],
  ["size-compressor", "Size Compressor", "Size"],
  ["subtitle-formatter", "Subtitle Formatter", "Subs"],
  ["safe-zone-preview", "Safe-Zone Preview", "Safe Zone"],
  ["grid-splitter", "Grid Splitter", "Grid"],
  ["timezone-overlap", "Time-Zone Overlap", "Zones"],
  ["receipt-splitter", "Receipt Splitter", "Bill"],
  ["column-list", "Column List", "Cols"],
  ["dedupe-sort", "Dedupe & Sort", "Dedupe"],
  ["line-wrap", "Line Wrap", "Wrap"],
  ["email-phone-extract", "Email & Phone Extract", "Emails"],
  ["url-extract", "URL Extract", "URLs"],
  ["number-extract", "Number Extract", "Numbers"],
];

function loadLocales() {
  const files = readdirSync(localesDir).filter((f) => f.endsWith(".json"));
  const packs = {};
  for (const file of files) {
    const pack = JSON.parse(readFileSync(join(localesDir, file), "utf8"));
    packs[pack.id] = pack;
  }
  return packs;
}

function escapeHtml(text) {
  return String(text)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

function toolHref(locale, slug) {
  if (!locale.pathPrefix) {
    return `/${slug}/`;
  }
  if (LOCALIZED_SLUGS.includes(slug)) {
    return `/${locale.pathPrefix}/${slug}/`;
  }
  return `/${slug}/`;
}

function hubHref(locale) {
  return locale.pathPrefix ? `/${locale.pathPrefix}/` : "/";
}

function hreflangHref(path) {
  return `${HREFLANG_ORIGIN}${path}`;
}

function hreflangLinks(packs, slug) {
  const lines = [];
  for (const pack of Object.values(packs)) {
    if (pack.id === "en") {
      lines.push(
        `    <link rel="alternate" hreflang="${pack.hreflang}" href="${hreflangHref(`/${slug}/`)}" />`,
      );
      continue;
    }
    lines.push(
      `    <link rel="alternate" hreflang="${pack.hreflang}" href="${hreflangHref(`/${pack.pathPrefix}/${slug}/`)}" />`,
    );
  }
  lines.push(
    `    <link rel="alternate" hreflang="x-default" href="${hreflangHref(`/${slug}/`)}" />`,
  );
  return lines.join("\n");
}

function hubHreflang(packs) {
  const lines = [];
  for (const pack of Object.values(packs)) {
    if (pack.id === "en") {
      lines.push(
        `    <link rel="alternate" hreflang="${pack.hreflang}" href="${hreflangHref("/")}" />`,
      );
      continue;
    }
    lines.push(
      `    <link rel="alternate" hreflang="${pack.hreflang}" href="${hreflangHref(`/${pack.pathPrefix}/`)}" />`,
    );
  }
  lines.push(
    `    <link rel="alternate" hreflang="x-default" href="${hreflangHref("/")}" />`,
  );
  return lines.join("\n");
}

function renderNav(locale, currentSlug, mobile) {
  const parts = [];
  for (const [slug, side, mob] of ENGLISH_NAV) {
    let label = mobile ? mob : side;
    if (locale.navLocalized?.[slug]) {
      label = mobile
        ? locale.navLocalized[slug].mobile
        : locale.navLocalized[slug].side;
    }
    const href = toolHref(locale, slug);
    const current =
      slug === currentSlug ? ' aria-current="page"' : "";
    parts.push(`          <a href="${href}"${current}>${escapeHtml(label)}</a>`);
  }
  return parts.join("\n");
}

function renderFaqsHtml(faqs) {
  return faqs
    .map(
      (faq) => `          <h3>${faq.q}</h3>
          <p>${faq.a}</p>`,
    )
    .join("\n");
}

function renderJsonLd(locale, slug, tool) {
  const url = toolHref(locale, slug);
  const graph = {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "SoftwareApplication",
        name: tool.h1,
        description: tool.description,
        url,
        applicationCategory: "UtilitiesApplication",
        operatingSystem: "Web browser",
        browserRequirements: "Requires JavaScript",
        offers: {
          "@type": "Offer",
          price: "0",
          priceCurrency: "USD",
        },
        isAccessibleForFree: true,
      },
      {
        "@type": "FAQPage",
        mainEntity: tool.faqs.map((faq) => ({
          "@type": "Question",
          name: faq.q,
          acceptedAnswer: {
            "@type": "Answer",
            text: faq.a.replace(/<[^>]+>/g, ""),
          },
        })),
      },
    ],
  };
  return JSON.stringify(graph, null, 2);
}

function renderTableStage(locale, tool) {
  const ui = locale.ui;
  return `        <section class="tool-stage" aria-label="${escapeHtml(tool.h1)}">
          <label class="field-label" for="input">${escapeHtml(tool.inputLabel)}</label>
          <textarea id="input" rows="10" placeholder="${escapeHtml(tool.placeholder)}" spellcheck="false"></textarea>
          <div class="mode-toggle mode-toggle--wrap" role="radiogroup" aria-label="${escapeHtml(tool.modeGroup)}">
            <label><input type="radio" name="mode" value="first" checked /><span>${escapeHtml(tool.modeFirst)}</span></label>
            <label><input type="radio" name="mode" value="all" /><span>${escapeHtml(tool.modeAll)}</span></label>
          </div>
          <div class="actions">
            <button type="button" class="btn-secondary" id="clear">${escapeHtml(ui.clear)}</button>
            <button type="button" class="btn-secondary" id="copy" disabled>${escapeHtml(ui.copy)}</button>
          </div>
          <p class="meta" id="meta" aria-live="polite"></p>
          <div class="output-panel" id="output-panel" hidden><pre id="output"></pre></div>
          <div class="ad-slot ad-slot--banner" aria-hidden="true">Ad slot</div>
          <p class="trust">${tool.trust}</p>
        </section>`;
}

function renderDiffStage(locale, tool) {
  const ui = locale.ui;
  return `        <section class="tool-stage" aria-label="${escapeHtml(tool.h1)}">
          <div class="extras-grid">
            <div>
              <label class="field-label" for="before">${escapeHtml(tool.beforeLabel)}</label>
              <textarea id="before" rows="10" placeholder="${escapeHtml(tool.beforePlaceholder)}" spellcheck="false"></textarea>
            </div>
            <div>
              <label class="field-label" for="after">${escapeHtml(tool.afterLabel)}</label>
              <textarea id="after" rows="10" placeholder="${escapeHtml(tool.afterPlaceholder)}" spellcheck="false"></textarea>
            </div>
          </div>
          <div class="actions">
            <button type="button" class="btn-secondary" id="clear">${escapeHtml(ui.clear)}</button>
            <button type="button" class="btn-secondary" id="copy" disabled>${escapeHtml(ui.copy)}</button>
          </div>
          <p class="meta" id="meta" aria-live="polite"></p>
          <div class="output-panel" id="output-panel" hidden><pre id="output"></pre></div>
          <div class="ad-slot ad-slot--banner" aria-hidden="true">Ad slot</div>
          <p class="trust">${tool.trust}</p>
        </section>`;
}

function renderEmailStage(locale, tool) {
  const ui = locale.ui;
  return `        <section class="tool-stage" aria-label="${escapeHtml(tool.h1)}">
          <label class="field-label" for="subject">${escapeHtml(tool.subjectLabel)}</label>
          <input id="subject" type="text" placeholder="${escapeHtml(tool.subjectPlaceholder)}" />
          <label class="field-label" for="input">${escapeHtml(tool.inputLabel)}</label>
          <textarea id="input" rows="10" placeholder="${escapeHtml(tool.placeholder)}" spellcheck="true"></textarea>
          <div class="mode-toggle mode-toggle--wrap" role="radiogroup" aria-label="${escapeHtml(tool.presetGroup)}">
            <label><input type="radio" name="preset" value="body" checked /><span>${escapeHtml(tool.presetBody)}</span></label>
            <label><input type="radio" name="preset" value="reply" /><span>${escapeHtml(tool.presetReply)}</span></label>
          </div>
          <label class="check-row"><input type="checkbox" id="keep-urls" /><span>${escapeHtml(tool.keepUrls)}</span></label>
          <div class="actions">
            <button type="button" class="btn-secondary" id="clear">${escapeHtml(ui.clear)}</button>
            <button type="button" class="btn-secondary" id="copy" disabled>${escapeHtml(ui.copy)}</button>
          </div>
          <p class="meta" id="meta" aria-live="polite"></p>
          <div class="output-panel" id="output-panel" hidden><pre id="output"></pre></div>
          <div class="ad-slot ad-slot--banner" aria-hidden="true">Ad slot</div>
          <p class="trust">${tool.trust}</p>
        </section>`;
}

function renderToolPage(locale, slug, packs) {
  const tool = locale.tools[slug];
  const title = `${tool.h1} – ${locale.titleSuffix}`;
  let stage;
  if (slug === "ai-table-csv") {
    stage = renderTableStage(locale, tool);
  } else if (slug === "prompt-diff") {
    stage = renderDiffStage(locale, tool);
  } else {
    stage = renderEmailStage(locale, tool);
  }
  const howExtra = tool.howExtra
    ? `\n          <p>${tool.howExtra}</p>`
    : "";

  return `<!DOCTYPE html>
<html lang="${escapeHtml(locale.htmlLang)}">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>${escapeHtml(title)}</title>
    <meta name="description" content="${escapeHtml(tool.description)}" />
${hreflangLinks(packs, slug)}
    <script type="application/ld+json">
${renderJsonLd(locale, slug, tool)}
    </script>
  </head>
  <body>
    <div class="shell">
      <aside class="sidebar" aria-label="Sidebar">
        <a class="nav-brand" href="${hubHref(locale)}">${escapeHtml(locale.brand)}</a>
        <nav class="tool-nav" aria-label="Tools">
${renderNav(locale, slug, false)}
        </nav>
        <div class="ad-slot" aria-hidden="true">Ad slot</div>
      </aside>

      <main>
        <div class="mobile-nav">
          <a class="nav-brand" href="${hubHref(locale)}">${escapeHtml(locale.brand)}</a>
${renderNav(locale, slug, true)}
        </div>

        <header class="hero">
          <p class="hero-brand">${escapeHtml(locale.brand)}</p>
          <h1 class="hero-title">${escapeHtml(tool.h1)}</h1>
          <p class="hero-copy">
            ${tool.hero}
          </p>
        </header>

${stage}

        <section class="guide" aria-labelledby="guide-title">
          <h2 id="guide-title">${escapeHtml(tool.howTitle)}</h2>
          <p>${tool.howBody}</p>${howExtra}
          <h3>${escapeHtml(tool.privacyTitle)}</h3>
          <p>${tool.privacyBody}</p>
${renderFaqsHtml(tool.faqs)}
        </section>
      </main>
    </div>
    <script type="module" src="${tool.script}"></script>
  </body>
</html>
`;
}

function renderHub(locale, packs) {
  const cards = LOCALIZED_SLUGS.map((slug) => {
    const card = locale.hub.cards[slug];
    return `          <li>
            <a href="${toolHref(locale, slug)}">
              <strong>${escapeHtml(card.title)}</strong>
              <span>${escapeHtml(card.blurb)}</span>
            </a>
          </li>`;
  }).join("\n");

  return `<!DOCTYPE html>
<html lang="${escapeHtml(locale.htmlLang)}">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>${escapeHtml(locale.hub.title)}</title>
    <meta name="description" content="${escapeHtml(locale.hub.description)}" />
${hubHreflang(packs)}
  </head>
  <body>
    <div class="shell">
      <aside class="sidebar" aria-label="Sidebar">
        <a class="nav-brand" href="${hubHref(locale)}">${escapeHtml(locale.brand)}</a>
        <nav class="tool-nav" aria-label="Tools">
${renderNav(locale, "", false)}
        </nav>
        <div class="ad-slot" aria-hidden="true">Ad slot</div>
      </aside>
      <main>
        <div class="mobile-nav">
          <a class="nav-brand" href="${hubHref(locale)}">${escapeHtml(locale.brand)}</a>
${renderNav(locale, "", true)}
        </div>
        <header class="hero">
          <p class="hero-brand">${escapeHtml(locale.brand)}</p>
          <h1 class="hero-title">${escapeHtml(locale.hub.h1)}</h1>
          <p class="hero-copy">${escapeHtml(locale.hub.intro)}</p>
          <p class="hero-copy"><a href="/">${escapeHtml(locale.hub.englishHub)}</a></p>
        </header>
        <ul class="hub-list" aria-label="${escapeHtml(locale.hub.h1)}">
${cards}
        </ul>
        <div class="ad-slot ad-slot--banner" aria-hidden="true">Ad slot</div>
      </main>
    </div>
    <script type="module" src="/src/hub.ts"></script>
  </body>
</html>
`;
}

function injectEnglishHreflang(packs) {
  for (const slug of LOCALIZED_SLUGS) {
    const path = join(root, slug, "index.html");
    let html = readFileSync(path, "utf8");
    const block = hreflangLinks(packs, slug);
    html = html.replace(
      /\n(?:\s*<link rel="alternate" hreflang="[^"]+" href="[^"]+" \/>\n)+/g,
      "\n",
    );
    html = html.replace(
      /(<meta name="description"[^>]*\/>)/,
      `$1\n${block}`,
    );
    writeFileSync(path, html);
    console.log(`hreflang → ${slug}/index.html`);
  }
}

function writeLocaleEntries(packs) {
  const entries = {};
  for (const pack of Object.values(packs)) {
    if (pack.id === "en") {
      continue;
    }
    const prefix = pack.pathPrefix;
    entries[`${prefix}Hub`] = join(root, prefix, "index.html");
    for (const slug of LOCALIZED_SLUGS) {
      const key = `${prefix}_${slug}`.replaceAll("-", "_");
      entries[key] = join(root, prefix, slug, "index.html");
    }
  }
  writeFileSync(
    join(root, "locale-entries.json"),
    JSON.stringify(entries, null, 2) + "\n",
  );
  console.log("wrote locale-entries.json");
}

function main() {
  const packs = loadLocales();
  const nonEn = Object.values(packs).filter((p) => p.id !== "en");

  for (const locale of nonEn) {
    const hubPath = join(root, locale.pathPrefix, "index.html");
    mkdirSync(dirname(hubPath), { recursive: true });
    writeFileSync(hubPath, renderHub(locale, packs));
    console.log(`wrote ${locale.pathPrefix}/index.html`);

    for (const slug of LOCALIZED_SLUGS) {
      const out = join(root, locale.pathPrefix, slug, "index.html");
      mkdirSync(dirname(out), { recursive: true });
      writeFileSync(out, renderToolPage(locale, slug, packs));
      console.log(`wrote ${locale.pathPrefix}/${slug}/index.html`);
    }
  }

  injectEnglishHreflang(packs);
  writeLocaleEntries(packs);

  // Validate JSON-LD on generated pages
  for (const locale of nonEn) {
    for (const slug of LOCALIZED_SLUGS) {
      const html = readFileSync(
        join(root, locale.pathPrefix, slug, "index.html"),
        "utf8",
      );
      const m = html.match(
        /<script type="application\/ld\+json">\s*([\s\S]*?)\s*<\/script>/,
      );
      if (!m) {
        throw new Error(`missing JSON-LD ${locale.id}/${slug}`);
      }
      JSON.parse(m[1]);
    }
  }
  console.log("JSON-LD OK for all locale tool pages");
}

main();
