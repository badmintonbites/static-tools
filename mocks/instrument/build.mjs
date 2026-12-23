import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = dirname(fileURLToPath(import.meta.url));

const groups = [
  {
    name: "Text",
    tools: [
      ["ai-output-cleaner", "Clean"],
      ["ai-to-docs-cleaner", "Docs"],
      ["hidden-char-inspector", "Hidden"],
      ["token-cost-calculator", "Tokens"],
      ["ai-json-fixer", "JSON"],
      ["citation-stripper", "Citations"],
      ["social-post-packager", "Posts"],
      ["ai-table-csv", "Tables"],
      ["prompt-diff", "Diff"],
      ["meeting-actions", "Actions"],
      ["email-reply-packager", "Reply"],
      ["pdf-line-break-fixer", "PDF"],
      ["csv-sanitizer", "CSV"],
      ["column-list", "Columns"],
      ["dedupe-sort", "Dedupe"],
      ["line-wrap", "Wrap"],
      ["email-phone-extract", "Contacts"],
      ["url-extract", "Links"],
      ["number-extract", "Numbers"],
    ],
  },
  {
    name: "Media",
    tools: [
      ["image-converter", "Convert"],
      ["size-compressor", "Compress"],
      ["subtitle-formatter", "Subtitles"],
      ["safe-zone-preview", "Safe zone"],
      ["grid-splitter", "Grid"],
    ],
  },
  {
    name: "More",
    tools: [
      ["timezone-overlap", "Zones"],
      ["receipt-splitter", "Split"],
      ["privacy", "Privacy"],
    ],
  },
];

const pages = {
  "ai-output-cleaner": {
    short: "Clean",
    title: "Make it ordinary again.",
    copy: "Paste AI text. Markdown, citations, and hidden characters fall away.",
    leftLabel: "Pasted",
    rightLabel: "Ready",
    left: "**Launch notes**[1]\n\nShip Friday. Keep the demo quiet.\n\n- Draft the customer email\n- Cut the extra slides",
    right: "Launch notes\n\nShip Friday. Keep the demo quiet.\n\nDraft the customer email\nCut the extra slides",
    status: "Removed markdown, a citation, and two hidden characters.",
    action: "Copy",
  },
  "ai-to-docs-cleaner": {
    short: "Docs",
    title: "Paste into Docs, cleanly.",
    copy: "Keep headings and lists. Leave the gray chat background behind.",
    leftLabel: "From chat",
    rightLabel: "Ready for Docs",
    left: "## Launch notes\n\nShip Friday.\n\n- Draft the email\n- Cut extra slides",
    right: "Launch notes\n\nShip Friday.\n\n• Draft the email\n• Cut extra slides",
    status: "Rich text stays on this device until you paste it.",
    action: "Copy rich text",
    rightClass: "preview",
  },
  "hidden-char-inspector": {
    short: "Hidden",
    title: "See what the eye misses.",
    copy: "Invisible marks light up before you decide to strip them.",
    leftLabel: "Pasted",
    rightLabel: "Marked",
    left: "Ship Friday. Keep the demo quiet.",
    rightHtml:
      'Ship Friday.<span class="mark">ZWSP</span> Keep the demo<span class="mark">NBSP</span>quiet.',
    status: "Two hidden characters found. Nothing left this device.",
    action: "Copy report",
  },
  "token-cost-calculator": {
    short: "Tokens",
    title: "Count it before you send it.",
    copy: "Token counts and rough API cost, calculated here.",
    custom: "tokens",
    status: "Counted locally. No prompt was uploaded.",
    action: "Copy count",
  },
  "ai-json-fixer": {
    short: "JSON",
    title: "Pull the JSON out.",
    copy: "Fences, trailing commas, and curly quotes get repaired here.",
    leftLabel: "From chat",
    rightLabel: "Valid JSON",
    left: 'Here is the payload:\n```json\n{ “ship”: true, }\n```',
    right: '{\n  "ship": true\n}',
    leftMono: true,
    rightMono: true,
    status: "Extracted one object and repaired two issues.",
    action: "Copy JSON",
  },
  "citation-stripper": {
    short: "Citations",
    title: "Keep the sentence. Drop the markers.",
    copy: "Footnotes and Sources lists leave. Ordinary links stay.",
    leftLabel: "Pasted",
    rightLabel: "Ready",
    left: "Ship Friday.[1]\n\nSources\n[1] Internal note",
    right: "Ship Friday.",
    status: "Removed one marker and the Sources list.",
    action: "Copy",
  },
  "social-post-packager": {
    short: "Posts",
    title: "Make the post fit.",
    copy: "Soft breaks join. The count stays in view.",
    leftLabel: "Draft",
    rightLabel: "Ready to post",
    left: "**Ship Friday.**\nKeep the demo quiet.",
    right: "Ship Friday. Keep the demo quiet.",
    status: "38 characters. Under the X and LinkedIn limits.",
    action: "Copy post",
  },
  "ai-table-csv": {
    short: "Tables",
    title: "Turn the table into CSV.",
    copy: "Pipe tables from chat become plain rows.",
    leftLabel: "Markdown table",
    rightLabel: "CSV",
    left: "| Item | Owner |\n| --- | --- |\n| Email | Mina |\n| Slides | Ken |",
    right: "Item,Owner\nEmail,Mina\nSlides,Ken",
    leftMono: true,
    rightMono: true,
    status: "Two rows exported. The table never left this browser.",
    action: "Copy CSV",
  },
  "prompt-diff": {
    short: "Diff",
    title: "See what changed.",
    copy: "Two prompts, one quiet comparison.",
    leftLabel: "Before",
    rightLabel: "After",
    left: "Write a short launch note.\nKeep it calm.",
    right: "Write a short launch note.\nKeep it calm.\nMention Friday.",
    status: "One line added.",
    action: "Copy diff",
  },
  "meeting-actions": {
    short: "Actions",
    title: "Lift the next steps out.",
    copy: "Checklist lines and Action: notes become a short list.",
    leftLabel: "Notes",
    rightLabel: "Actions",
    left: "Ship Friday.\nAction: Draft the customer email\n- [ ] Cut extra slides\nTODO: Book the room",
    right: "Draft the customer email\nCut extra slides\nBook the room",
    status: "Three actions found by pattern, not by a model.",
    action: "Copy list",
  },
  "email-reply-packager": {
    short: "Reply",
    title: "Make the reply sendable.",
    copy: "Markdown and quoted history drop away.",
    leftLabel: "Draft",
    rightLabel: "Ready",
    left: "**Thanks, Mina.**\nFriday works.\n\nOn Monday Mina wrote:\n> Can we ship this week?",
    right: "Thanks, Mina.\nFriday works.",
    status: "Removed emphasis and the quoted thread.",
    action: "Copy reply",
  },
  "pdf-line-break-fixer": {
    short: "PDF",
    title: "Put the paragraph back together.",
    copy: "Mid-sentence wraps join. Real paragraph breaks stay.",
    leftLabel: "Copied from PDF",
    rightLabel: "Ready",
    left: "Ship Friday. Keep the\ndemo quiet until the\ncustomer email is ready.\n\nThen send it.",
    right: "Ship Friday. Keep the demo quiet until the customer email is ready.\n\nThen send it.",
    status: "Joined three wrapped lines.",
    action: "Copy",
  },
  "csv-sanitizer": {
    short: "CSV",
    title: "Make the spreadsheet behave.",
    copy: "Delimiters, quotes, and dates get cleaned here.",
    leftLabel: "Messy CSV",
    rightLabel: "Clean CSV",
    left: 'Item;Owner;Date\n“Email”;Mina;12/22/26\nEmail;Mina;12/22/26',
    right: "Item,Owner,Date\nEmail,Mina,2026-12-22",
    leftMono: true,
    rightMono: true,
    status: "Fixed the delimiter, quotes, date, and one duplicate.",
    action: "Copy CSV",
  },
  "column-list": {
    short: "Columns",
    title: "Turn a column into a list.",
    copy: "One paste becomes a quoted SQL or CC line.",
    leftLabel: "Column",
    rightLabel: "List",
    left: "Mina\nKen\nAda",
    right: "'Mina', 'Ken', 'Ada'",
    status: "Three values, quoted and comma-separated.",
    action: "Copy list",
  },
  "dedupe-sort": {
    short: "Dedupe",
    title: "One of each, in order.",
    copy: "Blank lines and repeats leave. The rest sorts.",
    leftLabel: "List",
    rightLabel: "Ready",
    left: "Ken\nMina\nKen\n\nAda",
    right: "Ada\nKen\nMina",
    status: "Removed one duplicate and one blank line.",
    action: "Copy list",
  },
  "line-wrap": {
    short: "Wrap",
    title: "Wrap every line the same way.",
    copy: "Quotes, tags, or a path, applied once.",
    leftLabel: "Lines",
    rightLabel: "Wrapped",
    left: "Mina\nKen\nAda",
    right: '"Mina"\n"Ken"\n"Ada"',
    status: "Three lines wrapped in quotes.",
    action: "Copy",
  },
  "email-phone-extract": {
    short: "Contacts",
    title: "Lift the contacts out.",
    copy: "Emails and phone numbers come out of messy paste.",
    leftLabel: "Pasted",
    rightLabel: "Found",
    left: "Ask Mina at mina@example.com or 415-555-0142.\nKen: ken@example.com",
    right: "mina@example.com\nken@example.com\n415-555-0142",
    status: "Two emails and one phone number. The paste stayed here.",
    action: "Copy contacts",
  },
  "url-extract": {
    short: "Links",
    title: "Collect the links.",
    copy: "Tracking drops off. Domains can stand alone.",
    leftLabel: "Pasted",
    rightLabel: "Found",
    left: "See https://localpaste.com/clean?utm_source=chat and https://example.com/notes",
    right: "https://localpaste.com/clean\nhttps://example.com/notes",
    status: "Two URLs, tracking removed.",
    action: "Copy links",
  },
  "number-extract": {
    short: "Numbers",
    title: "Pull the amounts out.",
    copy: "Prices gather by currency, with totals.",
    leftLabel: "Pasted",
    rightLabel: "Found",
    left: "Dinner $48.50, taxi $16, dessert €7",
    right: "USD 64.50\nEUR 7.00",
    status: "Three amounts, totaled by currency.",
    action: "Copy totals",
  },
  "image-converter": {
    short: "Convert",
    title: "Change the format here.",
    copy: "HEIC, WebP, and AVIF become JPG or PNG on this device.",
    media: "Drop photos to convert",
    leftLabel: "Dropped",
    rightLabel: "Ready",
    left: "IMG_1842.HEIC\nIMG_1843.HEIC\ncover.webp",
    right: "IMG_1842.jpg\nIMG_1843.jpg\ncover.jpg",
    status: "Three files ready. Unlimited local batch.",
    action: "Download ZIP",
  },
  "size-compressor": {
    short: "Compress",
    title: "Hit the size you need.",
    copy: "Set a limit. The image shrinks until it fits.",
    media: "Drop an image",
    leftLabel: "Original",
    rightLabel: "Under 200 KB",
    left: "hero.png\n1.8 MB",
    right: "hero.jpg\n196 KB",
    status: "Compressed locally to the limit you set.",
    action: "Download",
    controls: ["200 KB", "1 MB", "Custom"],
  },
  "subtitle-formatter": {
    short: "Subtitles",
    title: "Clean the captions.",
    copy: "Shift, convert, or strip timing without uploading the file.",
    leftLabel: "SRT",
    rightLabel: "Ready",
    left: "1\n00:00:01,000 --> 00:00:03,000\n<i>Ship Friday.</i>",
    right: "1\n00:00:01,000 --> 00:00:03,000\nShip Friday.",
    leftMono: true,
    rightMono: true,
    status: "Removed styling tags. Timing stayed put.",
    action: "Download SRT",
  },
  "safe-zone-preview": {
    short: "Safe zone",
    title: "See what the app will cover.",
    copy: "TikTok, Reels, and Shorts guides sit on your own media.",
    custom: "safezone",
    status: "Preview stays in this browser.",
    action: "Download preview",
  },
  "grid-splitter": {
    short: "Grid",
    title: "Split one image into many.",
    copy: "Carousel slides or a profile grid, packed as a ZIP.",
    custom: "grid",
    status: "Nine tiles ready. The original never uploaded.",
    action: "Download ZIP",
  },
  "timezone-overlap": {
    short: "Zones",
    title: "Find the hour that works.",
    copy: "Cities line up. The overlap is the meeting.",
    custom: "zones",
    status: "Two shared hours found.",
    action: "Copy invite",
  },
  "receipt-splitter": {
    short: "Split",
    title: "Split the bill fairly.",
    copy: "Tax and tip follow each person’s share.",
    custom: "receipt",
    status: "Three people, tax and tip included.",
    action: "Copy summary",
  },
};

function prefix(depth) {
  return depth === 0 ? "./" : "../".repeat(depth);
}

function toolsSheet(depth, current) {
  const base = prefix(depth);
  return groups
    .map((group) => {
      const links = group.tools
        .map(([slug, label]) => {
          const href = slug === "privacy" ? `${base}privacy/` : `${base}${slug}/`;
          const currentAttr = current === slug ? ' aria-current="page"' : "";
          return `        <a href="${href}"${currentAttr}>${label}</a>`;
        })
        .join("\n");
      return `        <p class="tool-group">${group.name}</p>\n${links}`;
    })
    .join("\n");
}

function chrome(depth, current) {
  const base = prefix(depth);
  return `    <header class="chrome">
      <a class="brand" href="${base}">LocalPaste</a>
      <div class="chrome-actions">
        <a class="ghost" href="${base}privacy/"${current === "privacy" ? ' aria-current="page"' : ""}>Privacy</a>
        <button type="button" class="ghost" data-tools aria-expanded="false" aria-controls="tools-sheet">Tools</button>
      </div>
    </header>
    <nav class="tools-sheet" id="tools-sheet" aria-label="Tools">
      <div class="tool-grid">
${toolsSheet(depth, current)}
      </div>
    </nav>`;
}

function foot() {
  return `    <footer class="site-foot">
      <span>Runs on this device.</span>
      <span>Nothing is uploaded.</span>
    </footer>`;
}

function shell({ depth, title, current, body }) {
  const base = prefix(depth);
  return `<!DOCTYPE html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>${title} · LocalPaste</title>
    <link rel="stylesheet" href="${base}styles.css" />
  </head>
  <body>
    <div class="site">
${chrome(depth, current)}
      <main>
${body}
      </main>
${foot()}
    </div>
    <script src="${base}chrome.js"></script>
  </body>
</html>
`;
}

function pane(label, text, mono, html, extraClass) {
  const cls = extraClass || (mono ? "paper" : "paper");
  const tag = mono ? "pre" : "div";
  const content = html || escapeHtml(text || "");
  return `          <div>
            <p class="pane-label">${label}</p>
            <${tag} class="${cls}${mono ? "" : ""}">${content}</${tag}>
          </div>`;
}

function escapeHtml(value) {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;");
}

function controls(items) {
  if (!items?.length) return "";
  return `        <div class="choice-row">
${items.map((item) => `          <span class="mode">${item}</span>`).join("\n")}
        </div>`;
}

function customBody(page) {
  if (page.custom === "tokens") {
    return `        <div class="stats">
          <div class="stat"><span class="stat-label">Tokens</span><strong>186</strong></div>
          <div class="stat"><span class="stat-label">Claude</span><strong>$0.003</strong></div>
          <div class="stat"><span class="stat-label">Gemini</span><strong>$0.001</strong></div>
        </div>
        <div>
          <p class="pane-label">Pasted</p>
          <div class="paper">Ship Friday. Keep the demo quiet until the customer email is ready.</div>
        </div>`;
  }
  if (page.custom === "safezone") {
    return `        <div class="choice-row"><span class="mode">TikTok</span><span class="mode">Reels</span><span class="mode">Shorts</span></div>
        <div class="stage-preview" aria-label="Safe zone preview"><div class="safe-band"></div></div>`;
  }
  if (page.custom === "grid") {
    return `        <div class="choice-row"><span class="mode">3 × 3 grid</span><span class="mode">Carousel</span></div>
        <div class="grid-preview" aria-label="Grid preview">${"<span></span>".repeat(9)}</div>`;
  }
  if (page.custom === "zones") {
    return `        <div class="split">
          <div>
            <p class="pane-label">Cities</p>
            <div class="paper">San Francisco
London
Tokyo</div>
          </div>
          <div>
            <p class="pane-label">Overlap</p>
            <div class="paper out">9:00–10:00 San Francisco
17:00–18:00 London
02:00–03:00 Tokyo</div>
          </div>
        </div>`;
  }
  if (page.custom === "receipt") {
    return `        <div class="split">
          <div>
            <p class="pane-label">Bill</p>
            <div class="paper">Mina  $28
Ken   $22
Ada   $18
Tax    $6.80
Tip   $12</div>
          </div>
          <div>
            <p class="pane-label">Each person</p>
            <div class="paper out">Mina  $35.72
Ken   $28.07
Ada   $22.96</div>
          </div>
        </div>`;
  }
  return "";
}

function toolBody(page) {
  const media = page.media
    ? `        <div class="drop-well">${page.media}</div>\n`
    : "";
  const middle = page.custom
    ? customBody(page)
    : `        <div class="split">
${pane(page.leftLabel, page.left, page.leftMono)}
${pane(page.rightLabel, page.right, page.rightMono, page.rightHtml, page.rightClass || "paper out")}
        </div>`;
  return `        <article class="tool">
          <p class="kicker">${page.short}</p>
          <h1>${page.title}</h1>
          <p class="tool-copy">${page.copy}</p>
${media}${controls(page.controls)}
${middle}
          <div class="tool-foot">
            <p class="status">${page.status}</p>
            <button type="button" class="solid" data-copy>${page.action}</button>
          </div>
        </article>`;
}

function write(path, contents) {
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, contents);
}

write(
  join(root, "index.html"),
  shell({
    depth: 0,
    title: "Paste",
    current: "home",
    body: `        <section class="home">
          <h1>Paste.</h1>
          <p class="lede">It stays on this device.</p>
          <label class="sr" for="home-paste">Paste text or drop a file</label>
          <textarea id="home-paste" class="paste-well" placeholder="Text, a table, or a file"></textarea>
          <div class="suggest" id="home-suggest">
            <a class="chip primary" href="./ai-output-cleaner/">Clean</a>
            <a class="chip" href="./ai-json-fixer/">JSON</a>
            <a class="chip" href="./ai-table-csv/">Tables</a>
            <a class="chip" href="./citation-stripper/">Citations</a>
          </div>
          <p class="privacy">Nothing is uploaded.</p>
          <button type="button" class="textbtn" id="home-sample">Use a sample paste</button>
        </section>`,
  }),
);

write(
  join(root, "privacy", "index.html"),
  shell({
    depth: 1,
    title: "Privacy",
    current: "privacy",
    body: `        <article class="plain">
          <p class="kicker">Privacy</p>
          <h1>Your paste stays here.</h1>
          <p>Each tool runs in this browser. Text, images, and files are processed on this device. LocalPaste does not upload them to finish the job.</p>
          <p>There is no account, and there is no ad network on these pages. If you copy a result, it goes to your clipboard. If you download a file, it stays on your machine.</p>
        </article>`,
  }),
);

for (const [slug, page] of Object.entries(pages)) {
  write(
    join(root, slug, "index.html"),
    shell({
      depth: 1,
      title: page.short,
      current: slug,
      body: toolBody(page),
    }),
  );
}

console.log(`Wrote ${Object.keys(pages).length + 2} mock pages`);
