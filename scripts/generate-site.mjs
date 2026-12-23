#!/usr/bin/env node
/**
 * Site generator: nav, SEO, hreflang, lang switcher, related tools, sitemap,
 * locale hubs/pages from tools-catalog.json + locales/*.json + site-origin.json.
 */
import {
  existsSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  writeFileSync,
} from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { createInstrumentChrome } from "./instrument-chrome.mjs";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const catalog = JSON.parse(
  readFileSync(join(root, "tools-catalog.json"), "utf8"),
);
const origin = JSON.parse(
  readFileSync(join(root, "site-origin.json"), "utf8"),
).origin.replace(/\/$/, "");

const LOCALES = ["en", "de", "ja", "es", "pt-br", "fr"];
const LOCALE_META = {
  en: { htmlLang: "en", hreflang: "en", pathPrefix: "", titleSuffix: "Free & Private | LocalPaste" },
  de: { htmlLang: "de", hreflang: "de", pathPrefix: "de", titleSuffix: "Kostenlos & Privat | LocalPaste" },
  ja: { htmlLang: "ja", hreflang: "ja", pathPrefix: "ja", titleSuffix: "無料・プライベート | LocalPaste" },
  es: { htmlLang: "es", hreflang: "es", pathPrefix: "es", titleSuffix: "Gratis y privado | LocalPaste" },
  "pt-br": {
    htmlLang: "pt-BR",
    hreflang: "pt-BR",
    pathPrefix: "pt-br",
    titleSuffix: "Grátis e privado | LocalPaste",
  },
  fr: { htmlLang: "fr", hreflang: "fr", pathPrefix: "fr", titleSuffix: "Gratuit et privé | LocalPaste" },
};

const SWITCHER_LABELS = {
  en: "EN",
  de: "DE",
  ja: "JA",
  es: "ES",
  "pt-br": "PT",
  fr: "FR",
};

function loadLocalePacks() {
  const dir = join(root, "locales");
  const uiDir = join(dir, "ui");
  const packs = {};
  for (const file of readdirSync(dir).filter((f) => f.endsWith(".json"))) {
    const pack = JSON.parse(readFileSync(join(dir, file), "utf8"));
    const uiPath = join(uiDir, `${pack.id}.json`);
    const ui = existsSync(uiPath)
      ? JSON.parse(readFileSync(uiPath, "utf8"))
      : {};
    if (pack.uiCategories && !ui.categories) {
      ui.categories = pack.uiCategories;
    }
    pack.ui = ui;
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

function abs(path) {
  return `${origin}${path.startsWith("/") ? path : `/${path}`}`;
}

function toolPath(localeId, slug) {
  const prefix = LOCALE_META[localeId].pathPrefix;
  return prefix ? `/${prefix}/${slug}/` : `/${slug}/`;
}

function hubPath(localeId) {
  const prefix = LOCALE_META[localeId].pathPrefix;
  return prefix ? `/${prefix}/` : "/";
}

function localizedSlugs(packs) {
  const en = packs.en?.tools ? Object.keys(packs.en.tools) : [];
  // A slug is localizable if every non-en pack has tools[slug] OR we treat catalog.i18n tools that exist in pack
  const fromCatalog = catalog.tools.filter((t) => t.i18n).map((t) => t.slug);
  return fromCatalog.filter((slug) =>
    LOCALES.every((id) => id === "en" || packs[id]?.tools?.[slug]),
  );
}

function toolLink(localeId, tool, currentSlug, mobile, packs, shipped) {
  const pack = packs[localeId] || packs.en;
  const locLabel = pack.navLocalized?.[tool.slug];
  const label = mobile
    ? locLabel?.mobile || tool.navMobile
    : locLabel?.side || tool.navSide;
  const href = shipped.includes(tool.slug)
    ? toolPath(localeId, tool.slug)
    : `/${tool.slug}/`;
  const current = tool.slug === currentSlug ? ' aria-current="page"' : "";
  return `<a href="${href}"${current}>${escapeHtml(label)}</a>`;
}

const CATEGORY_ORDER = ["ai", "text", "media", "util"];

function categoryLabels(packs, localeId) {
  const pack = packs[localeId] || packs.en;
  return (
    pack.ui?.categories ||
    catalog.categories || {
      ai: "AI paste",
      text: "Text & lists",
      media: "Media",
      util: "Utilities",
    }
  );
}

function toolsByCategory() {
  const byCat = Object.fromEntries(CATEGORY_ORDER.map((c) => [c, []]));
  for (const tool of catalog.tools) {
    const cat = tool.category || "util";
    (byCat[cat] || byCat.util).push(tool);
  }
  return byCat;
}

function hubCardMeta(localeId, tool, packs) {
  const pack = packs[localeId] || packs.en;
  const card = pack.hub?.cards?.[tool.slug];
  const title = card?.title || tool.hubTitle || tool.navSide;
  let blurb = card?.blurb || "";
  if (!blurb || blurb === title) {
    blurb =
      tool.hubBlurb ||
      pack.tools?.[tool.slug]?.description ||
      card?.blurb ||
      "";
  }
  return { title, blurb };
}

function renderHubSections(localeId, packs, shipped, options = {}) {
  const { includeMeta = false } = options;
  const cats = categoryLabels(packs, localeId);
  const byCat = toolsByCategory();
  const pack = packs[localeId] || packs.en;
  const sections = [];
  for (const cat of CATEGORY_ORDER) {
    const tools = (byCat[cat] || []).filter(
      (t) => localeId === "en" || shipped.includes(t.slug),
    );
    if (!tools.length) continue;
    const items = tools
      .map((tool) => {
        const { title, blurb } = hubCardMeta(localeId, tool, packs);
        const href =
          localeId === "en" || shipped.includes(tool.slug)
            ? toolPath(localeId, tool.slug)
            : `/${tool.slug}/`;
        return `          <li>
            <a href="${href}">
              <strong>${escapeHtml(title)}</strong>
              <span>${escapeHtml(blurb)}</span>
            </a>
          </li>`;
      })
      .join("\n");
    sections.push(
      `        <section class="hub-section" aria-labelledby="hub-cat-${cat}">
          <h2 class="hub-section__title" id="hub-cat-${cat}">${escapeHtml(cats[cat] || cat)}</h2>
          <ul class="hub-list">
${items}
          </ul>
        </section>`,
    );
  }
  if (includeMeta) {
    const moreTitle =
      pack.ui?.moreNav ||
      ({
        en: "More",
        de: "Mehr",
        ja: "その他",
        es: "Más",
        "pt-br": "Mais",
        fr: "Plus",
      }[localeId] || "More");
    const privacyLabel = pack.ui?.privacyNav || "Privacy";
    const privacyBlurb =
      pack.ui?.privacyHubBlurb ||
      "How on-device processing works on LocalPaste.";
    const localesBlurb =
      pack.ui?.localesHubBlurb ||
      "Browse the same tools in Deutsch, 日本語, Español, Português (Brasil), and Français.";
    const localeLinks = LOCALES.filter((id) => id !== "en")
      .map((id) => {
        const label = SWITCHER_LABELS[id];
        return `<a href="${hubPath(id)}">${escapeHtml(label)}</a>`;
      })
      .join(" · ");
    sections.push(
      `        <section class="hub-section hub-section--meta" aria-labelledby="hub-cat-more">
          <h2 class="hub-section__title" id="hub-cat-more">${escapeHtml(moreTitle)}</h2>
          <ul class="hub-list">
          <li>
            <a href="/privacy/">
              <strong>${escapeHtml(privacyLabel)}</strong>
              <span>${escapeHtml(privacyBlurb)}</span>
            </a>
          </li>
          <li>
            <div class="hub-meta-card">
              <strong>${escapeHtml(pack.hub?.h1 || "Localized tools")}</strong>
              <span>${escapeHtml(localesBlurb)}</span>
              <p class="hub-meta-card__langs">${localeLinks}</p>
            </div>
          </li>
          </ul>
        </section>`,
    );
  }
  return sections.join("\n\n");
}

function renderNav(localeId, currentSlug, mobile, packs, shipped) {
  const pack = packs[localeId] || packs.en;
  if (mobile) {
    return renderMobileNav(localeId, currentSlug, packs, shipped);
  }
  const cats = categoryLabels(packs, localeId);
  const byCat = toolsByCategory();
  const lines = [];
  for (const cat of CATEGORY_ORDER) {
    const tools = byCat[cat] || [];
    if (!tools.length) continue;
    lines.push(
      `          <p class="tool-nav__cat">${escapeHtml(cats[cat] || cat)}</p>`,
    );
    for (const tool of tools) {
      lines.push(
        `          ${toolLink(localeId, tool, currentSlug, false, packs, shipped)}`,
      );
    }
  }
  lines.push(
    `          <a href="/privacy/">${escapeHtml(pack.ui?.privacyNav || "Privacy")}</a>`,
  );
  return lines.join("\n");
}

function renderMobileNav(localeId, currentSlug, packs, shipped) {
  const pack = packs[localeId] || packs.en;
  const cats = categoryLabels(packs, localeId);
  const byCat = toolsByCategory();
  const blocks = [];
  for (const cat of CATEGORY_ORDER) {
    const tools = byCat[cat] || [];
    if (!tools.length) continue;
    const open = tools.some((t) => t.slug === currentSlug) ? " open" : "";
    const links = tools
      .map(
        (t) =>
          `            ${toolLink(localeId, t, currentSlug, true, packs, shipped)}`,
      )
      .join("\n");
    blocks.push(
      `          <details class="mobile-nav-group"${open}>\n            <summary>${escapeHtml(cats[cat] || cat)}</summary>\n${links}\n          </details>`,
    );
  }
  blocks.push(
    `          <a href="/privacy/">${escapeHtml(pack.ui?.privacyNav || "Privacy")}</a>`,
  );
  return blocks.join("\n");
}

function renderLangSwitcher(localeId, slug, shipped) {
  const items = LOCALES.map((id) => {
    let href;
    if (!slug) {
      href = hubPath(id);
    } else if (shipped.includes(slug)) {
      href = toolPath(id, slug);
    } else if (id === "en") {
      href = `/${slug}/`;
    } else {
      href = hubPath(id);
    }
    const cls = id === localeId ? ' class="lang-switcher__current"' : "";
    const aria = id === localeId ? ' aria-current="true"' : "";
    return `<a href="${href}"${cls}${aria} hreflang="${LOCALE_META[id].hreflang}">${SWITCHER_LABELS[id]}</a>`;
  });
  return `<nav class="lang-switcher" aria-label="Language">${items.join("")}</nav>`;
}

function renderRelated(localeId, slug, packs, shipped) {
  const tool = catalog.tools.find((t) => t.slug === slug);
  if (!tool?.related?.length) {
    return "";
  }
  const pack = packs[localeId] || packs.en;
  const title = pack.ui?.relatedTitle || "Related tools";
  const links = tool.related
    .map((rel) => {
      const meta = catalog.tools.find((t) => t.slug === rel);
      if (!meta) {
        return "";
      }
      const label =
        pack.navLocalized?.[rel]?.side ||
        pack.tools?.[rel]?.h1 ||
        meta.hubTitle ||
        meta.navSide;
      const href = shipped.includes(rel)
        ? toolPath(localeId, rel)
        : `/${rel}/`;
      return `<li><a href="${href}">${escapeHtml(label)}</a></li>`;
    })
    .filter(Boolean)
    .join("\n");
  return `<div class="related-tools"><h3>${escapeHtml(title)}</h3><ul>\n${links}\n</ul></div>`;
}

function headSeo({ localeId, slug, title, description, shipped }) {
  const path = slug ? toolPath(localeId, slug) : hubPath(localeId);
  const canonical = abs(path);
  const ogImage = abs("/og-default.png");
  const lines = [
    `    <link rel="canonical" href="${canonical}" />`,
    `    <meta property="og:type" content="website" />`,
    `    <meta property="og:title" content="${escapeHtml(title)}" />`,
    `    <meta property="og:description" content="${escapeHtml(description)}" />`,
    `    <meta property="og:url" content="${canonical}" />`,
    `    <meta property="og:image" content="${ogImage}" />`,
    `    <meta name="twitter:card" content="summary_large_image" />`,
    `    <meta name="twitter:image" content="${ogImage}" />`,
  ];
  if (slug && shipped.includes(slug)) {
    for (const id of LOCALES) {
      lines.push(
        `    <link rel="alternate" hreflang="${LOCALE_META[id].hreflang}" href="${abs(toolPath(id, slug))}" />`,
      );
    }
    lines.push(
      `    <link rel="alternate" hreflang="x-default" href="${abs(`/${slug}/`)}" />`,
    );
  }
  return lines.join("\n");
}

function analyticsSnippet() {
  try {
    const cfg = JSON.parse(
      readFileSync(join(root, "analytics.json"), "utf8"),
    );
    if (!cfg.enabled || !cfg.domain || !cfg.scriptSrc) {
      return "";
    }
    return `    <script defer data-domain="${escapeHtml(cfg.domain)}" src="${escapeHtml(cfg.scriptSrc)}"></script>`;
  } catch {
    return "";
  }
}

function patchEnglishPage(slug, packs, shipped, chrome) {
  const path = join(root, slug, "index.html");
  if (!existsSync(path)) {
    return;
  }
  let html = readFileSync(path, "utf8");
  const pack = packs.en;
  const toolCopy = pack.tools?.[slug];
  const h1 =
    toolCopy?.h1 ||
    html.match(/<h1 class="hero-title">([\s\S]*?)<\/h1>/)?.[1]?.replace(/<[^>]+>/g, "").trim() ||
    slug;
  const description =
    toolCopy?.description ||
    html.match(/<meta\b[^>]*\bname="description"[^>]*\bcontent="([^"]*)"/)?.[1] ||
    "";
  const title = `${h1.replace(/&amp;/g, "&")} – ${LOCALE_META.en.titleSuffix}`;

  // Strip old SEO alternates / canonical / og / analytics
  html = html.replace(/\n\s*<link rel="canonical"[^>]*>/g, "");
  html = html.replace(/\n\s*<link rel="alternate" hreflang="[^"]+" href="[^"]+"\s*\/>/g, "");
  html = html.replace(/\n\s*<meta property="og:[^"]+" content="[^"]*"\s*\/>/g, "");
  html = html.replace(/\n\s*<meta name="twitter:card"[^>]*>/g, "");
  html = html.replace(/\n\s*<meta name="twitter:image"[^>]*>/g, "");
  html = html.replace(
    /\n\s*<script[^>]*data-domain="[^"]*"[^>]*><\/script>/g,
    "",
  );

  const seo = headSeo({
    localeId: "en",
    slug,
    title,
    description,
    shipped,
  });
  const analytics = analyticsSnippet();
  html = html.replace(
    /(<meta\b[^>]*\bname="description"[^>]*\/?>)/,
    `$1\n${seo}${analytics ? `\n${analytics}` : ""}`,
  );

  // Ensure title matches
  html = html.replace(/<title>[\s\S]*?<\/title>/, `<title>${escapeHtml(title)}</title>`);

  html = html.replace(/<nav class="lang-switcher"[\s\S]*?<\/nav>\s*/g, "");

  // Related tools before </section> of guide or after trust
  html = html.replace(/<div class="related-tools"[\s\S]*?<\/div>\s*/g, "");
  const related = renderRelated("en", slug, packs, shipped);
  if (related && html.includes('class="guide"')) {
    html = html.replace(
      /(<\/section>\s*<\/main>)/,
      `          ${related}\n        $1`,
    );
  }

  // Privacy mention in trust if missing
  if (!html.includes('href="/privacy/"') && html.includes('class="trust"')) {
    html = html.replace(
      /(<p class="trust">)([\s\S]*?)(<\/p>)/,
      `$1$2 <a href="/privacy/">Privacy</a>.$3`,
    );
  }

  // Absolute JSON-LD urls
  html = html.replace(
    /("url"\s*:\s*")\/([^"]+)(")/g,
    `$1${origin}/$2$3`,
  );
  html = html.replace(/"@type"\s*:\s*"WebApplication"/g, '"@type": "SoftwareApplication"');

  let inner = chrome.extractMainInner(html);
  inner = chrome.applyEnglishToolCopy(inner, slug);
  html = chrome.applyInstrumentShell(html, "en", slug, packs, shipped, inner);

  writeFileSync(path, html);
  console.log(`patched en/${slug}/`);
}

function patchEnglishHub(packs, shipped, chrome) {
  const path = join(root, "index.html");
  if (!existsSync(path)) {
    return;
  }
  let html = readFileSync(path, "utf8");
  html = html.replace(/\n\s*<link rel="canonical"[^>]*>/g, "");
  html = html.replace(/\n\s*<link rel="alternate" hreflang="[^"]+" href="[^"]+"\s*\/>/g, "");
  html = html.replace(/\n\s*<meta property="og:[^"]+" content="[^"]*"\s*\/>/g, "");
  html = html.replace(/\n\s*<meta name="twitter:card"[^>]*>/g, "");
  html = html.replace(/\n\s*<meta name="twitter:image"[^>]*>/g, "");
  html = html.replace(
    /\n\s*<script[^>]*data-domain="[^"]*"[^>]*><\/script>/g,
    "",
  );

  const title =
    html.match(/<title>\s*([\s\S]*?)\s*<\/title>/)?.[1]?.replace(/\s+/g, " ").trim() ||
    "LocalPaste";
  const description =
    html.match(/<meta\b[^>]*\bname="description"[^>]*\bcontent="([^"]*)"/)?.[1] || "";
  const seo = headSeo({
    localeId: "en",
    slug: "",
    title: title.replace(/&amp;/g, "&"),
    description,
    shipped,
  });
  // Hub needs locale alternates for hubs
  const hubAlts = LOCALES.map(
    (id) =>
      `    <link rel="alternate" hreflang="${LOCALE_META[id].hreflang}" href="${abs(hubPath(id))}" />`,
  ).join("\n");
  const analytics = analyticsSnippet();
  const inject = `${seo}\n${hubAlts}\n    <link rel="alternate" hreflang="x-default" href="${abs("/")}" />${analytics ? `\n${analytics}` : ""}`;
  html = html.replace(
    /(<meta\b[^>]*\bname="description"[^>]*\/?>)/,
    `$1\n${inject}`,
  );

  const guide = chrome.extractGuide(html);
  const mainInner = chrome.renderHomeMain("en", packs, shipped, guide, {
    includeMeta: true,
  });
  html = chrome.applyInstrumentShell(html, "en", "", packs, shipped, mainInner);

  writeFileSync(path, html);
  console.log("patched en hub /");
}

function writeSitemap(shipped) {
  const urls = new Set();
  urls.add(`${origin}/`);
  urls.add(`${origin}/privacy/`);
  for (const tool of catalog.tools) {
    urls.add(`${origin}/${tool.slug}/`);
  }
  for (const id of LOCALES) {
    if (id === "en") continue;
    urls.add(`${origin}${hubPath(id)}`);
    for (const slug of shipped) {
      urls.add(`${origin}${toolPath(id, slug)}`);
    }
  }
  const body = [...urls]
    .sort()
    .map(
      (u) => `  <url><loc>${u}</loc></url>`,
    )
    .join("\n");
  const xml = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${body}\n</urlset>\n`;
  mkdirSync(join(root, "public"), { recursive: true });
  writeFileSync(join(root, "public/sitemap.xml"), xml);
  writeFileSync(
    join(root, "public/robots.txt"),
    `User-agent: *\nAllow: /\nSitemap: ${origin}/sitemap.xml\n`,
  );
  console.log(`sitemap urls: ${urls.size}`);
}

function writeViteEntries(shipped) {
  const entries = {
    main: join(root, "index.html"),
    privacy: join(root, "privacy/index.html"),
  };
  for (const tool of catalog.tools) {
    entries[tool.viteKey] = join(root, tool.slug, "index.html");
  }
  for (const id of LOCALES) {
    if (id === "en") continue;
    const prefix = LOCALE_META[id].pathPrefix;
    entries[`${prefix}Hub`] = join(root, prefix, "index.html");
    for (const slug of shipped) {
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

function writePrivacyPage(packs, chrome) {
  const title = "Privacy – Free & Private | LocalPaste";
  const canonical = abs("/privacy/");
  const ogImage = abs("/og-default.png");
  const analytics = analyticsSnippet();
  const shipped = localizedSlugs(packs);
  let analyticsCopy =
    "No analytics script is injected while <code>analytics.json</code> has <code>enabled: false</code> (the default). There is no cookie banner for analytics in that state.";
  try {
    const cfg = JSON.parse(
      readFileSync(join(root, "analytics.json"), "utf8"),
    );
    if (cfg.enabled && cfg.domain) {
      analyticsCopy = `When enabled, this site loads a privacy-oriented first-party analytics script (${escapeHtml(cfg.provider || "plausible")}) for <code>${escapeHtml(cfg.domain)}</code>. It is not an ad network. Replace <code>SITE_ORIGIN</code> before turning analytics on.`;
    }
  } catch {
    /* keep default */
  }
  const html = `<!DOCTYPE html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>${escapeHtml(title)}</title>
    <meta name="description" content="How LocalPaste processes paste and files: on-device by default, no upload for these utilities." />
    <link rel="canonical" href="${canonical}" />
    <meta property="og:type" content="website" />
    <meta property="og:title" content="${escapeHtml(title)}" />
    <meta property="og:description" content="Local-first tools privacy: processing stays on your device." />
    <meta property="og:url" content="${canonical}" />
    <meta property="og:image" content="${ogImage}" />
    <meta name="twitter:card" content="summary_large_image" />
    <meta name="twitter:image" content="${ogImage}" />
${analytics ? `${analytics}\n` : ""}  </head>
  <body>
${chrome.wrapSite(
    "en",
    "privacy",
    packs,
    shipped,
    `        <a class="skip-link" href="#main-content">Skip to content</a>
        <article class="plain" id="main-content">
          <p class="kicker">Privacy</p>
          <h1>Your paste stays here.</h1>
          <p>These utilities run in your browser. Paste and local files are processed on-device for the tools themselves.</p>
        </article>
        <section class="guide" aria-labelledby="guide-title">
          <h2 id="guide-title">What stays on your device</h2>
          <p>Tool logic (cleaners, extractors, converters, calculators) runs client-side. There is no upload step required to use a tool’s core feature.</p>
          <h3>Ads</h3>
          <p>This site does not show ads and does not load ad-network scripts.</p>
          <h3>Site origin</h3>
          <p>Canonical, Open Graph, and hreflang URLs currently use the configured <code>SITE_ORIGIN</code> (default <code>${escapeHtml(origin)}</code>). Replace it in <code>site-origin.json</code> before production.</p>
          <h3>Analytics</h3>
          <p>${analyticsCopy}</p>
          <p><a href="/">Back to paste</a></p>
        </section>`,
  )}
    <script type="module" src="/src/hub.ts"></script>
  </body>
</html>
`;
  mkdirSync(join(root, "privacy"), { recursive: true });
  writeFileSync(join(root, "privacy/index.html"), html);
  console.log("wrote privacy/");
}

// Re-export locale page rendering by importing logic from previous generator patterns
import { pathToFileURL } from "node:url";

async function main() {
  const packs = loadLocalePacks();
  // Ensure ui.privacyNav / relatedTitle on packs
  for (const id of Object.keys(packs)) {
    packs[id].ui = packs[id].ui || {};
    if (!packs[id].ui.privacyNav) {
      const map = {
        en: "Privacy",
        de: "Datenschutz",
        ja: "プライバシー",
        es: "Privacidad",
        "pt-br": "Privacidade",
        fr: "Confidentialité",
      };
      packs[id].ui.privacyNav = map[id] || "Privacy";
    }
    if (!packs[id].ui.toolsNav) {
      const map = {
        en: "Tools",
        de: "Werkzeuge",
        ja: "ツール",
        es: "Herramientas",
        "pt-br": "Ferramentas",
        fr: "Outils",
      };
      packs[id].ui.toolsNav = map[id] || "Tools";
    }
    if (!packs[id].ui.relatedTitle) {
      const map = {
        en: "Related tools",
        de: "Verwandte Tools",
        ja: "関連ツール",
        es: "Herramientas relacionadas",
        "pt-br": "Ferramentas relacionadas",
        fr: "Outils connexes",
      };
      packs[id].ui.relatedTitle = map[id] || "Related tools";
    }
  }

  const shipped = localizedSlugs(packs);
  console.log("shipped localized tools:", shipped.join(", ") || "(none)");

  const chrome = createInstrumentChrome({
    catalog,
    escapeHtml,
    toolPath,
    hubPath,
    renderLangSwitcher,
  });

  writePrivacyPage(packs, chrome);
  patchEnglishHub(packs, shipped, chrome);
  for (const tool of catalog.tools) {
    patchEnglishPage(tool.slug, packs, shipped, chrome);
  }

  // Delegate locale HTML emission to generate-locale-pages core by spawning updated inline
  const { generateLocales } = await import(
    pathToFileURL(join(root, "scripts/locale-emit.mjs")).href
  );
  generateLocales({
    root,
    catalog,
    packs,
    origin,
    shipped,
    LOCALE_META,
    SWITCHER_LABELS,
    escapeHtml,
    abs,
    toolPath,
    hubPath,
    renderNav,
    renderHubSections,
    renderLangSwitcher,
    renderRelated,
    headSeo,
    analyticsSnippet,
    chrome,
  });

  writeSitemap(shipped);
  writeViteEntries(shipped);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
