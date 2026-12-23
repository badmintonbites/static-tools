/** Instrument chrome: header, Tools sheet, footer, homepage, shell wrap. */

export const INSTRUMENT_GROUPS = [
  { id: "text", cats: ["ai", "text"], fallback: "Text" },
  { id: "media", cats: ["media"], fallback: "Media" },
  { id: "more", cats: ["util"], fallback: "More" },
];

export const EN_TOOL_COPY = {
  "ai-output-cleaner": {
    kicker: "Clean",
    title: "Make it ordinary again.",
    copy: "Paste AI text. Markdown, citations, and hidden characters fall away.",
  },
  "ai-to-docs-cleaner": {
    kicker: "Docs",
    title: "Paste into Docs, cleanly.",
    copy: "Keep headings and lists. Leave the gray chat background behind.",
  },
  "hidden-char-inspector": {
    kicker: "Hidden",
    title: "See what the eye misses.",
    copy: "Invisible marks light up before you decide to strip them.",
  },
  "token-cost-calculator": {
    kicker: "Tokens",
    title: "Count it before you send it.",
    copy: "Token counts and rough API cost, calculated here.",
  },
  "ai-json-fixer": {
    kicker: "JSON",
    title: "Pull the JSON out.",
    copy: "Fences, trailing commas, and curly quotes get repaired here.",
  },
  "citation-stripper": {
    kicker: "Citations",
    title: "Keep the sentence. Drop the markers.",
    copy: "Footnotes and Sources lists leave. Ordinary links stay.",
  },
  "social-post-packager": {
    kicker: "Posts",
    title: "Make the post fit.",
    copy: "Soft breaks join. The count stays in view.",
  },
  "ai-table-csv": {
    kicker: "Tables",
    title: "Turn the table into CSV.",
    copy: "Pipe tables from chat become plain rows.",
  },
  "prompt-diff": {
    kicker: "Diff",
    title: "See what changed.",
    copy: "Two prompts, one quiet comparison.",
  },
  "meeting-actions": {
    kicker: "Actions",
    title: "Lift the next steps out.",
    copy: "Checklist lines and Action: notes become a short list.",
  },
  "email-reply-packager": {
    kicker: "Reply",
    title: "Make the reply sendable.",
    copy: "Markdown and quoted history drop away.",
  },
  "pdf-line-break-fixer": {
    kicker: "PDF",
    title: "Put the paragraph back together.",
    copy: "Mid-sentence wraps join. Real paragraph breaks stay.",
  },
  "csv-sanitizer": {
    kicker: "CSV",
    title: "Make the spreadsheet behave.",
    copy: "Delimiters, quotes, and dates get cleaned here.",
  },
  "column-list": {
    kicker: "Columns",
    title: "Turn a column into a list.",
    copy: "One paste becomes a quoted SQL or CC line.",
  },
  "dedupe-sort": {
    kicker: "Dedupe",
    title: "One of each, in order.",
    copy: "Blank lines and repeats leave. The rest sorts.",
  },
  "line-wrap": {
    kicker: "Wrap",
    title: "Wrap every line the same way.",
    copy: "Quotes, tags, or a path, applied once.",
  },
  "email-phone-extract": {
    kicker: "Contacts",
    title: "Lift the contacts out.",
    copy: "Emails and phone numbers come out of messy paste.",
  },
  "url-extract": {
    kicker: "Links",
    title: "Collect the links.",
    copy: "Tracking drops off. Domains can stand alone.",
  },
  "number-extract": {
    kicker: "Numbers",
    title: "Pull the amounts out.",
    copy: "Prices gather by currency, with totals.",
  },
  "image-converter": {
    kicker: "Convert",
    title: "Change the format here.",
    copy: "HEIC, WebP, and AVIF become JPG or PNG on this device.",
  },
  "size-compressor": {
    kicker: "Compress",
    title: "Hit the size you need.",
    copy: "Set a limit. The image shrinks until it fits.",
  },
  "subtitle-formatter": {
    kicker: "Subtitles",
    title: "Clean the captions.",
    copy: "Shift, convert, or strip timing without uploading the file.",
  },
  "safe-zone-preview": {
    kicker: "Safe zone",
    title: "See what the app will cover.",
    copy: "TikTok, Reels, and Shorts guides sit on your own media.",
  },
  "grid-splitter": {
    kicker: "Grid",
    title: "Split one image into many.",
    copy: "Carousel slides or a profile grid, packed as a ZIP.",
  },
  "timezone-overlap": {
    kicker: "Zones",
    title: "Find the hour that works.",
    copy: "Cities line up. The overlap is the meeting.",
  },
  "receipt-splitter": {
    kicker: "Split",
    title: "Split the bill fairly.",
    copy: "Tax and tip follow each person’s share.",
  },
};

const GROUP_LABELS = {
  en: { text: "Text", media: "Media", more: "More" },
  de: { text: "Text", media: "Medien", more: "Mehr" },
  ja: { text: "テキスト", media: "メディア", more: "その他" },
  es: { text: "Texto", media: "Medios", more: "Más" },
  "pt-br": { text: "Texto", media: "Mídia", more: "Mais" },
  fr: { text: "Texte", media: "Médias", more: "Plus" },
};

export function createInstrumentChrome(ctx) {
  const {
    catalog,
    escapeHtml,
    toolPath,
    hubPath,
    renderLangSwitcher,
  } = ctx;

  function ui(packs, localeId) {
    return (packs[localeId] || packs.en).ui || {};
  }

  function shortLabel(localeId, tool, packs) {
    const pack = packs[localeId] || packs.en;
    return pack.navLocalized?.[tool.slug]?.mobile || tool.navMobile || tool.navSide;
  }

  function indexLabel(localeId, tool, packs) {
    const pack = packs[localeId] || packs.en;
    return (
      pack.hub?.cards?.[tool.slug]?.title ||
      tool.hubTitle ||
      shortLabel(localeId, tool, packs)
    );
  }

  function toolHref(localeId, tool, shipped) {
    return shipped.includes(tool.slug) || localeId === "en"
      ? toolPath(localeId, tool.slug)
      : `/${tool.slug}/`;
  }

  function groupLabel(localeId, groupId) {
    return GROUP_LABELS[localeId]?.[groupId] || GROUP_LABELS.en[groupId];
  }

  function toolsByGroup() {
    const byCat = Object.fromEntries(
      ["ai", "text", "media", "util"].map((cat) => [cat, []]),
    );
    for (const tool of catalog.tools) {
      (byCat[tool.category] || byCat.util).push(tool);
    }
    return INSTRUMENT_GROUPS.map((group) => ({
      ...group,
      tools: group.cats.flatMap((cat) => byCat[cat] || []),
    }));
  }

  function renderToolsSheet(localeId, currentSlug, packs, shipped) {
    const pack = packs[localeId] || packs.en;
    const privacyHref = "/privacy/";
    const blocks = toolsByGroup().map((group) => {
      const links = group.tools
        .filter((tool) => localeId === "en" || shipped.includes(tool.slug))
        .map((tool) => {
          const current =
            tool.slug === currentSlug ? ' aria-current="page"' : "";
          return `        <a href="${toolHref(localeId, tool, shipped)}"${current}>${escapeHtml(shortLabel(localeId, tool, packs))}</a>`;
        })
        .join("\n");
      return `        <p class="tool-group">${escapeHtml(groupLabel(localeId, group.id))}</p>\n${links}`;
    });
    blocks.push(
      `        <a href="${privacyHref}"${currentSlug === "privacy" ? ' aria-current="page"' : ""}>${escapeHtml(pack.ui?.privacyNav || "Privacy")}</a>`,
    );
    return blocks.join("\n");
  }

  function renderChrome(localeId, currentSlug, packs, shipped) {
    const pack = packs[localeId] || packs.en;
    const brand = pack.brand || "LocalPaste";
    const privacyLabel = pack.ui?.privacyNav || "Privacy";
    const toolsLabel = pack.ui?.toolsNav || "Tools";
    const privacyCurrent =
      currentSlug === "privacy" ? ' aria-current="page"' : "";
    return `    <header class="chrome">
      <a class="brand" href="${hubPath(localeId)}">${escapeHtml(brand)}</a>
      <div class="chrome-actions">
        ${renderLangSwitcher(localeId, currentSlug === "privacy" ? "" : currentSlug, shipped)}
        <a class="ghost" href="/privacy/"${privacyCurrent}>${escapeHtml(privacyLabel)}</a>
        <button type="button" class="ghost" data-tools aria-expanded="false" aria-controls="tools-sheet">${escapeHtml(toolsLabel)}</button>
      </div>
    </header>
    <nav class="tools-sheet" id="tools-sheet" aria-label="${escapeHtml(toolsLabel)}">
      <div class="tool-grid">
${renderToolsSheet(localeId, currentSlug, packs, shipped)}
      </div>
    </nav>`;
  }

  function renderFoot(localeId, packs) {
    const strings = ui(packs, localeId);
    return `    <footer class="site-foot">
      <span>${escapeHtml(strings.footDevice || "Runs on this device.")}</span>
      <span>${escapeHtml(strings.footNothingUploaded || "Nothing is uploaded.")}</span>
    </footer>`;
  }

  function wrapSite(localeId, currentSlug, packs, shipped, mainInner) {
    const skip = mainInner.includes('class="skip-link"')
      ? ""
      : `        <a class="skip-link" href="#main-content">Skip to content</a>\n`;
    return `    <div class="site">
${renderChrome(localeId, currentSlug, packs, shipped)}
      <main>
${skip}${mainInner}
      </main>
${renderFoot(localeId, packs)}
    </div>`;
  }

  function extractMainInner(html) {
    const match = html.match(/<main\b[^>]*>([\s\S]*)<\/main>/i);
    if (!match) {
      throw new Error("page is missing <main>");
    }
    let inner = match[1];
    inner = inner.replace(/<a class="skip-link"[\s\S]*?<\/a>\s*/gi, "");
    inner = inner.replace(/<div class="mobile-nav">[\s\S]*?<\/div>\s*/i, "");
    inner = inner.replace(/<nav class="lang-switcher"[\s\S]*?<\/nav>\s*/g, "");
    inner = inner.replace(/<header class="chrome"[\s\S]*?<\/header>\s*/g, "");
    inner = inner.replace(/<nav class="tools-sheet"[\s\S]*?<\/nav>\s*/g, "");
    inner = inner.replace(/<footer class="site-foot"[\s\S]*?<\/footer>\s*/g, "");
    return inner.replace(/^\n+|\n+$/g, "");
  }

  function extractGuide(html) {
    const match = html.match(/<section class="guide"[\s\S]*?<\/section>/);
    return match ? match[0] : "";
  }

  function applyEnglishToolCopy(inner, slug) {
    const copy = EN_TOOL_COPY[slug];
    if (!copy) return inner;
    let next = inner;
    if (!/class="kicker"/.test(next)) {
      next = next.replace(
        /<header class="hero"[^>]*>/,
        (open) => `${open}\n          <p class="kicker">${escapeHtml(copy.kicker)}</p>`,
      );
    } else {
      next = next.replace(
        /<p class="kicker">[\s\S]*?<\/p>/,
        `<p class="kicker">${escapeHtml(copy.kicker)}</p>`,
      );
    }
    next = next.replace(
      /<h1 class="hero-title"[^>]*>[\s\S]*?<\/h1>/,
      `<h1 class="hero-title">${escapeHtml(copy.title)}</h1>`,
    );
    next = next.replace(
      /<p class="hero-copy">[\s\S]*?<\/p>/,
      `<p class="hero-copy">${escapeHtml(copy.copy)}</p>`,
    );
    next = next.replace(/<p class="hero-brand">[\s\S]*?<\/p>\s*/g, "");
    return next;
  }

  function applyInstrumentShell(html, localeId, currentSlug, packs, shipped, mainInner) {
    const inner = mainInner ?? extractMainInner(html);
    const skip = `        <a class="skip-link" href="#main-content">Skip to content</a>\n`;
    const withSkip = inner.includes('class="skip-link"')
      ? inner
      : `${skip}${inner}`;
    const body = wrapSite(localeId, currentSlug, packs, shipped, withSkip);
    if (/<body>[\s\S]*<\/body>/.test(html)) {
      return html.replace(
        /<body>[\s\S]*<\/body>/,
        `<body>\n${body}\n    ${extractModuleScript(html)}\n  </body>`,
      );
    }
    return html;
  }

  function extractModuleScript(html) {
    return (
      html.match(/<script type="module" src="[^"]+"><\/script>/)?.[0] ||
      `<script type="module" src="/src/hub.ts"></script>`
    );
  }

  function suggestionChips(localeId, packs, shipped) {
    const chips = [
      ["ai-output-cleaner", true],
      ["ai-json-fixer", false],
      ["ai-table-csv", false],
      ["citation-stripper", false],
    ];
    return chips
      .map(([slug, primary]) => {
        const tool = catalog.tools.find((item) => item.slug === slug);
        const href = toolHref(localeId, tool, shipped);
        const cls = primary ? "chip primary" : "chip";
        return `            <a class="${cls}" href="${href}" data-handoff>${escapeHtml(shortLabel(localeId, tool, packs))}</a>`;
      })
      .join("\n");
  }

  function renderQuietIndex(localeId, packs, shipped, options = {}) {
    const { includeMeta = false } = options;
    const pack = packs[localeId] || packs.en;
    const sections = toolsByGroup().map((group) => {
      const items = group.tools
        .filter((tool) => localeId === "en" || shipped.includes(tool.slug))
        .map((tool) => {
          return `          <li><a href="${toolHref(localeId, tool, shipped)}">${escapeHtml(indexLabel(localeId, tool, packs))}</a></li>`;
        });
      if (includeMeta && group.id === "more") {
        items.push(
          `          <li><a href="/privacy/">${escapeHtml(pack.ui?.privacyNav || "Privacy")}</a></li>`,
        );
      }
      const localeLinks =
        includeMeta && group.id === "more"
          ? `\n          <p class="index-langs">${["de", "ja", "es", "pt-br", "fr"]
              .map(
                (id) =>
                  `<a href="${hubPath(id)}">${id === "pt-br" ? "PT" : id.toUpperCase()}</a>`,
              )
              .join(" · ")}</p>`
          : "";
      return `        <section class="tool-index${includeMeta && group.id === "more" ? " tool-index--meta" : ""}" aria-labelledby="index-${group.id}">
          <h2 id="index-${group.id}">${escapeHtml(groupLabel(localeId, group.id))}</h2>
          <ul>
${items.join("\n")}
          </ul>${localeLinks}
        </section>`;
    });
    return sections.join("\n\n");
  }

  function renderHomeMain(localeId, packs, shipped, guideHtml, options = {}) {
    const strings = ui(packs, localeId);
    const paste = strings.homePaste || "Paste.";
    const lede = strings.homeLede || "It stays on this device.";
    const placeholder = strings.homePlaceholder || "Text, a table, or a file";
    const nothing = strings.homeNothingUploaded || "Nothing is uploaded.";
    const sample = strings.homeSample || "Use a sample paste";
    const label = strings.homePasteLabel || "Paste text or drop a file";
    const guide = guideHtml
      ? `\n        ${guideHtml}`
      : "";
    return `        <section class="home">
          <h1>${escapeHtml(paste)}</h1>
          <p class="lede">${escapeHtml(lede)}</p>
          <label class="sr" for="home-paste">${escapeHtml(label)}</label>
          <textarea id="home-paste" class="paste-well" placeholder="${escapeHtml(placeholder)}" spellcheck="false"></textarea>
          <div class="suggest" id="home-suggest">
${suggestionChips(localeId, packs, shipped)}
          </div>
          <p class="privacy">${escapeHtml(nothing)}</p>
          <button type="button" class="textbtn" id="home-sample">${escapeHtml(sample)}</button>
        </section>
${renderQuietIndex(localeId, packs, shipped, options)}${guide}`;
  }

  return {
    renderChrome,
    renderFoot,
    wrapSite,
    extractMainInner,
    extractGuide,
    applyEnglishToolCopy,
    applyInstrumentShell,
    renderQuietIndex,
    renderHomeMain,
    renderToolsSheet,
  };
}
