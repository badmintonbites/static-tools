/** Locale HTML emitters used by generate-site.mjs */
import { mkdirSync, readFileSync, writeFileSync, existsSync } from "node:fs";
import { dirname, join } from "node:path";

export function generateLocales(ctx) {
  const {
    root,
    catalog,
    packs,
    origin,
    shipped,
    LOCALE_META,
    escapeHtml,
    abs,
    toolPath,
    hubPath,
    renderNav,
    renderLangSwitcher,
    renderRelated,
    headSeo,
    analyticsSnippet = () => "",
  } = ctx;

  function renderFaqsHtml(faqs) {
    return (faqs || [])
      .map(
        (faq) => `          <h3>${faq.q}</h3>
          <p>${faq.a}</p>`,
      )
      .join("\n");
  }

  function renderJsonLd(localeId, slug, tool) {
    const url = abs(toolPath(localeId, slug));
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
          offers: { "@type": "Offer", price: "0", priceCurrency: "USD" },
          isAccessibleForFree: true,
        },
        {
          "@type": "FAQPage",
          mainEntity: (tool.faqs || []).map((faq) => ({
            "@type": "Question",
            name: faq.q,
            acceptedAnswer: {
              "@type": "Answer",
              text: String(faq.a).replace(/<[^>]+>/g, ""),
            },
          })),
        },
      ],
    };
    return JSON.stringify(graph, null, 2);
  }

  function inferStage(slug) {
    if (slug === "ai-table-csv") return "table";
    if (slug === "prompt-diff") return "diff";
    if (slug === "email-reply-packager") return "email";
    return "clone";
  }

  function renderInteractiveStage(locale, slug, tool) {
    const ui = locale.ui;
    const stage = inferStage(slug);
    const trust = `${tool.trust} <a href="/privacy/">${escapeHtml(ui.privacyNav || "Privacy")}</a>.`;
    if (stage === "table") {
      return `        <section class="tool-stage" aria-label="${escapeHtml(tool.h1)}">
          <label class="field-label" for="input">${escapeHtml(tool.inputLabel)}</label>
          <textarea id="input" rows="10" placeholder="${escapeHtml(tool.placeholder || "")}" spellcheck="false"></textarea>
          <div class="mode-toggle mode-toggle--wrap" role="radiogroup" aria-label="${escapeHtml(tool.modeGroup || "")}">
            <label><input type="radio" name="mode" value="first" checked /><span>${escapeHtml(tool.modeFirst || "")}</span></label>
            <label><input type="radio" name="mode" value="all" /><span>${escapeHtml(tool.modeAll || "")}</span></label>
          </div>
          <div class="actions">
            <button type="button" class="btn-secondary" id="clear">${escapeHtml(ui.clear)}</button>
            <button type="button" class="btn-secondary" id="copy" disabled>${escapeHtml(ui.copy)}</button>
          </div>
          <p class="meta" id="meta" aria-live="polite"></p>
          <div class="output-panel" id="output-panel" hidden><pre id="output"></pre></div>
          <div class="ad-slot ad-slot--banner" aria-hidden="true">Ad slot</div>
          <p class="trust">${trust}</p>
        </section>`;
    }
    if (stage === "diff") {
      return `        <section class="tool-stage" aria-label="${escapeHtml(tool.h1)}">
          <div class="extras-grid">
            <div>
              <label class="field-label" for="before">${escapeHtml(tool.beforeLabel)}</label>
              <textarea id="before" rows="10" placeholder="${escapeHtml(tool.beforePlaceholder || "")}" spellcheck="false"></textarea>
            </div>
            <div>
              <label class="field-label" for="after">${escapeHtml(tool.afterLabel)}</label>
              <textarea id="after" rows="10" placeholder="${escapeHtml(tool.afterPlaceholder || "")}" spellcheck="false"></textarea>
            </div>
          </div>
          <div class="actions">
            <button type="button" class="btn-secondary" id="clear">${escapeHtml(ui.clear)}</button>
            <button type="button" class="btn-secondary" id="copy" disabled>${escapeHtml(ui.copy)}</button>
          </div>
          <p class="meta" id="meta" aria-live="polite"></p>
          <div class="output-panel" id="output-panel" hidden><pre id="output"></pre></div>
          <div class="ad-slot ad-slot--banner" aria-hidden="true">Ad slot</div>
          <p class="trust">${trust}</p>
        </section>`;
    }
    return `        <section class="tool-stage" aria-label="${escapeHtml(tool.h1)}">
          <label class="field-label" for="subject">${escapeHtml(tool.subjectLabel)}</label>
          <input id="subject" type="text" placeholder="${escapeHtml(tool.subjectPlaceholder || "")}" />
          <label class="field-label" for="input">${escapeHtml(tool.inputLabel)}</label>
          <textarea id="input" rows="10" placeholder="${escapeHtml(tool.placeholder || "")}" spellcheck="true"></textarea>
          <div class="mode-toggle mode-toggle--wrap" role="radiogroup" aria-label="${escapeHtml(tool.presetGroup || "")}">
            <label><input type="radio" name="preset" value="body" checked /><span>${escapeHtml(tool.presetBody || "")}</span></label>
            <label><input type="radio" name="preset" value="reply" /><span>${escapeHtml(tool.presetReply || "")}</span></label>
          </div>
          <label class="check-row"><input type="checkbox" id="keep-urls" /><span>${escapeHtml(tool.keepUrls || "")}</span></label>
          <div class="actions">
            <button type="button" class="btn-secondary" id="clear">${escapeHtml(ui.clear)}</button>
            <button type="button" class="btn-secondary" id="copy" disabled>${escapeHtml(ui.copy)}</button>
          </div>
          <p class="meta" id="meta" aria-live="polite"></p>
          <div class="output-panel" id="output-panel" hidden><pre id="output"></pre></div>
          <div class="ad-slot ad-slot--banner" aria-hidden="true">Ad slot</div>
          <p class="trust">${trust}</p>
        </section>`;
  }

  function renderBuiltToolPage(localeId, slug) {
    const locale = packs[localeId];
    const meta = LOCALE_META[localeId];
    const tool = locale.tools[slug];
    const cat = catalog.tools.find((t) => t.slug === slug);
    const title = `${tool.h1} – ${meta.titleSuffix}`;
    const seo = headSeo({
      localeId,
      slug,
      title,
      description: tool.description,
      shipped,
    });
    const analytics = analyticsSnippet();
    const howExtra = tool.howExtra ? `\n          <p>${tool.howExtra}</p>` : "";
    const related = renderRelated(localeId, slug, packs, shipped);
    return `<!DOCTYPE html>
<html lang="${escapeHtml(meta.htmlLang)}">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>${escapeHtml(title)}</title>
    <meta name="description" content="${escapeHtml(tool.description)}" />
${seo}${analytics ? `\n${analytics}` : ""}
    <script type="application/ld+json">
${renderJsonLd(localeId, slug, tool)}
    </script>
  </head>
  <body>
    <div class="shell">
      <aside class="sidebar" aria-label="Sidebar">
        <a class="nav-brand" href="${hubPath(localeId)}">${escapeHtml(locale.brand || "Tools")}</a>
        <nav class="tool-nav" aria-label="Tools">
${renderNav(localeId, slug, false, packs, shipped)}
        </nav>
        <div class="ad-slot" aria-hidden="true">Ad slot</div>
      </aside>
      <main>
        <a class="skip-link" href="#main-content">Skip to content</a>
        <div class="mobile-nav">
          <a class="nav-brand" href="${hubPath(localeId)}">${escapeHtml(locale.brand || "Tools")}</a>
${renderNav(localeId, slug, true, packs, shipped)}
        </div>
        <header class="hero" id="main-content">
          ${renderLangSwitcher(localeId, slug, shipped)}
          <p class="hero-brand">${escapeHtml(locale.brand || "Tools")}</p>
          <h1 class="hero-title">${escapeHtml(tool.h1)}</h1>
          <p class="hero-copy">${tool.hero}</p>
        </header>
${renderInteractiveStage(locale, slug, tool)}
        <section class="guide" aria-labelledby="guide-title">
          <h2 id="guide-title">${escapeHtml(tool.howTitle)}</h2>
          <p>${tool.howBody}</p>${howExtra}
          <h3>${escapeHtml(tool.privacyTitle)}</h3>
          <p>${tool.privacyBody}</p>
${renderFaqsHtml(tool.faqs)}
          ${related}
        </section>
      </main>
    </div>
    <script type="module" src="${cat?.script || tool.script}"></script>
  </body>
</html>
`;
  }

  function applyLabels(html, labels) {
    if (!labels || typeof labels !== "object") {
      return html;
    }
    // Function replacer avoids `$10` in translations being parsed as `$` + group 1.
    const withValue = (value) => {
      const text = escapeHtml(String(value));
      return (_match, before, after) => `${before}${text}${after}`;
    };
    // Longer EN sources first so nested phrases don’t clash.
    const entries = Object.entries(labels).sort(
      (a, b) => b[0].length - a[0].length,
    );
    for (const [key, value] of entries) {
      const colon = key.indexOf(":");
      if (colon < 0) continue;
      const kind = key.slice(0, colon);
      const source = key.slice(colon + 1);
      if (!source || value == null || value === source) continue;
      const escSource = source.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      if (kind === "ph") {
        html = html.replace(
          new RegExp(`(placeholder=")${escSource}(")`, "g"),
          withValue(value),
        );
        continue;
      }
      if (kind === "aria") {
        html = html.replace(
          new RegExp(`(aria-label=")${escSource}(")`, "g"),
          withValue(value),
        );
        continue;
      }
      if (kind === "label") {
        html = html.replace(
          new RegExp(
            `(<label\\b[^>]*class="[^"]*field-label[^"]*"[^>]*>)\\s*${escSource}\\s*(</label>)`,
            "g",
          ),
          withValue(value),
        );
        // Also bare labels without relying solely on class order
        html = html.replace(
          new RegExp(
            `(<label\\b(?![^>]*class="[^"]*check-row)[^>]*>)\\s*${escSource}\\s*(</label>)`,
            "g",
          ),
          withValue(value),
        );
        continue;
      }
      if (kind === "span") {
        html = html.replace(
          new RegExp(`(<span>)\\s*${escSource}\\s*(</span>)`, "g"),
          withValue(value),
        );
        continue;
      }
      if (kind === "btn") {
        html = html.replace(
          new RegExp(
            `(<button\\b[^>]*>)\\s*${escSource}\\s*(</button>)`,
            "g",
          ),
          withValue(value),
        );
        continue;
      }
    }
    return html;
  }

  function renderGuideSection(tool, related) {
    const howExtra = tool.howExtra ? `\n          <p>${tool.howExtra}</p>` : "";
    return `        <section class="guide" aria-labelledby="guide-title">
          <h2 id="guide-title">${escapeHtml(tool.howTitle || "How it works")}</h2>
          <p>${tool.howBody || ""}</p>${howExtra}
          <h3>${escapeHtml(tool.privacyTitle || "Privacy")}</h3>
          <p>${tool.privacyBody || ""}</p>
${renderFaqsHtml(tool.faqs)}
          ${related || ""}
        </section>`;
  }

  /** Clone EN interactive HTML and overlay localized SEO/chrome. */
  function renderClonedToolPage(localeId, slug) {
    const enPath = join(root, slug, "index.html");
    if (!existsSync(enPath)) {
      throw new Error(`missing EN page for clone: ${slug}`);
    }
    const locale = packs[localeId];
    const meta = LOCALE_META[localeId];
    const tool = locale.tools[slug];
    let html = readFileSync(enPath, "utf8");
    const title = `${tool.h1} – ${meta.titleSuffix}`;

    html = html.replace(/<html[^>]*>/, `<html lang="${escapeHtml(meta.htmlLang)}">`);
    html = html.replace(/<title>[\s\S]*?<\/title>/, `<title>${escapeHtml(title)}</title>`);
    html = html.replace(
      /<meta\b[^>]*\bname="description"[^>]*\/?>/,
      `<meta name="description" content="${escapeHtml(tool.description)}" />`,
    );
    html = html.replace(/\n\s*<link rel="canonical"[^>]*>/g, "");
    html = html.replace(/\n\s*<link rel="alternate" hreflang="[^"]+" href="[^"]+"\s*\/>/g, "");
    html = html.replace(/\n\s*<meta property="og:[^"]+" content="[^"]*"\s*\/>/g, "");
    html = html.replace(/\n\s*<meta name="twitter:card"[^>]*>/g, "");
    html = html.replace(/\n\s*<meta name="twitter:image"[^>]*>/g, "");
    html = html.replace(/<nav class="lang-switcher"[\s\S]*?<\/nav>\s*/g, "");
    html = html.replace(/<div class="related-tools"[\s\S]*?<\/div>\s*/g, "");
    html = html.replace(/<a class="skip-link"[\s\S]*?<\/a>\s*/g, "");

    const seo = headSeo({
      localeId,
      slug,
      title,
      description: tool.description,
      shipped,
    });
    const analytics = analyticsSnippet();
    html = html.replace(
      /(<meta\b[^>]*\bname="description"[^>]*\/?>)/,
      `$1\n${seo}${analytics ? `\n${analytics}` : ""}`,
    );

    html = html.replace(
      /(<nav class="tool-nav"[^>]*>)([\s\S]*?)(<\/nav>)/,
      `$1\n${renderNav(localeId, slug, false, packs, shipped)}\n        $3`,
    );
    html = html.replace(
      /(<div class="mobile-nav">\s*<a class="nav-brand"[^>]*>[\s\S]*?<\/a>)([\s\S]*?)(<\/div>)/,
      `$1\n${renderNav(localeId, slug, true, packs, shipped)}\n        $3`,
    );
    html = html.replace(
      /href="\/"/g,
      `href="${hubPath(localeId)}"`,
    );
    html = html.replace(
      /(<header class="hero"[^>]*>)/,
      `<a class="skip-link" href="#main-content">Skip to content</a>\n        $1\n          ${renderLangSwitcher(localeId, slug, shipped)}\n`,
    );
    html = html.replace(
      /<h1 class="hero-title">[\s\S]*?<\/h1>/,
      `<h1 class="hero-title" id="main-content">${escapeHtml(tool.h1)}</h1>`,
    );
    if (tool.hero) {
      html = html.replace(
        /<p class="hero-copy">[\s\S]*?<\/p>/,
        `<p class="hero-copy">${tool.hero}</p>`,
      );
    }

    html = applyLabels(html, tool.labels);

    if (tool.trust) {
      html = html.replace(
        /<p class="trust">[\s\S]*?<\/p>/,
        `<p class="trust">${tool.trust} <a href="/privacy/">${escapeHtml(locale.ui?.privacyNav || "Privacy")}</a>.</p>`,
      );
    }

    // Replace JSON-LD block
    html = html.replace(
      /<script type="application\/ld\+json">[\s\S]*?<\/script>/,
      `<script type="application/ld+json">\n${renderJsonLd(localeId, slug, tool)}\n    </script>`,
    );

    const related = renderRelated(localeId, slug, packs, shipped);
    if (html.includes('class="guide"')) {
      html = html.replace(
        /<section class="guide"[\s\S]*?<\/section>/,
        renderGuideSection(tool, related),
      );
    }
    return html;
  }

  function renderHub(localeId) {
    const locale = packs[localeId];
    const meta = LOCALE_META[localeId];
    const title = locale.hub?.title || `Tools – ${meta.titleSuffix}`;
    const description = locale.hub?.description || "";
    const cards = shipped
      .map((slug) => {
        const card = locale.hub?.cards?.[slug] || {
          title: locale.tools[slug]?.h1 || slug,
          blurb: locale.tools[slug]?.description || "",
        };
        return `          <li>
            <a href="${toolPath(localeId, slug)}">
              <strong>${escapeHtml(card.title)}</strong>
              <span>${escapeHtml(card.blurb)}</span>
            </a>
          </li>`;
      })
      .join("\n");

    const hubAlts = ["en", "de", "ja", "es", "pt-br", "fr"]
      .map(
        (id) =>
          `    <link rel="alternate" hreflang="${LOCALE_META[id].hreflang}" href="${abs(hubPath(id))}" />`,
      )
      .join("\n");

    return `<!DOCTYPE html>
<html lang="${escapeHtml(meta.htmlLang)}">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>${escapeHtml(title)}</title>
    <meta name="description" content="${escapeHtml(description)}" />
    <link rel="canonical" href="${abs(hubPath(localeId))}" />
${hubAlts}
    <link rel="alternate" hreflang="x-default" href="${abs("/")}" />
    <meta property="og:type" content="website" />
    <meta property="og:title" content="${escapeHtml(title)}" />
    <meta property="og:description" content="${escapeHtml(description)}" />
    <meta property="og:url" content="${abs(hubPath(localeId))}" />
    <meta property="og:image" content="${abs("/og-default.png")}" />
    <meta name="twitter:card" content="summary_large_image" />
    <meta name="twitter:image" content="${abs("/og-default.png")}" />
${analyticsSnippet() ? `${analyticsSnippet()}\n` : ""}  </head>
  <body>
    <div class="shell">
      <aside class="sidebar" aria-label="Sidebar">
        <a class="nav-brand" href="${hubPath(localeId)}">${escapeHtml(locale.brand || "Tools")}</a>
        <nav class="tool-nav" aria-label="Tools">
${renderNav(localeId, "", false, packs, shipped)}
        </nav>
        <div class="ad-slot" aria-hidden="true">Ad slot</div>
      </aside>
      <main>
        <div class="mobile-nav">
          <a class="nav-brand" href="${hubPath(localeId)}">${escapeHtml(locale.brand || "Tools")}</a>
${renderNav(localeId, "", true, packs, shipped)}
        </div>
        <header class="hero">
          ${renderLangSwitcher(localeId, shipped[0] || "ai-table-csv", shipped)}
          <p class="hero-brand">${escapeHtml(locale.brand || "Tools")}</p>
          <h1 class="hero-title">${escapeHtml(locale.hub?.h1 || "Tools")}</h1>
          <p class="hero-copy">${escapeHtml(locale.hub?.intro || "")}</p>
          <p class="hero-copy"><a href="/">${escapeHtml(locale.hub?.englishHub || "All tools (English)")}</a></p>
        </header>
        <ul class="hub-list" aria-label="${escapeHtml(locale.hub?.h1 || "Tools")}">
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

  for (const localeId of Object.keys(packs)) {
    if (localeId === "en") continue;
    const prefix = LOCALE_META[localeId].pathPrefix;
    const hubFile = join(root, prefix, "index.html");
    mkdirSync(dirname(hubFile), { recursive: true });
    writeFileSync(hubFile, renderHub(localeId));
    console.log(`wrote ${prefix}/index.html`);

    for (const slug of shipped) {
      const out = join(root, prefix, slug, "index.html");
      mkdirSync(dirname(out), { recursive: true });
      const html =
        inferStage(slug) === "clone"
          ? renderClonedToolPage(localeId, slug)
          : renderBuiltToolPage(localeId, slug);
      writeFileSync(out, html);
      const m = html.match(
        /<script type="application\/ld\+json">\s*([\s\S]*?)\s*<\/script>/,
      );
      if (!m) throw new Error(`missing JSON-LD ${localeId}/${slug}`);
      JSON.parse(m[1]);
      console.log(`wrote ${prefix}/${slug}/index.html`);
    }
  }
  console.log("JSON-LD OK for locale tool pages; origin", origin);
}
