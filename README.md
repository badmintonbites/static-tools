# static-tools

Local-first browser utilities on Cloudflare Workers Static Assets. Brand TBD.

Set the public site URL in [`site-origin.json`](./site-origin.json) (`SITE_ORIGIN`, default `https://tools.example.com`) before production—canonical, Open Graph, JSON-LD, hreflang, and sitemap use it. Optional Plausible analytics lives in [`analytics.json`](./analytics.json) (`enabled: false` by default); the generator injects the script only when `enabled` is true and `domain` is set. Default Open Graph image: [`public/og-default.png`](./public/og-default.png). Tool list / related links live in [`tools-catalog.json`](./tools-catalog.json). SEO/hub/labels live in [`locales/*.json`](./locales/); runtime status/copy strings live in [`locales/ui/*.json`](./locales/ui/) (imported by `uiMessages`). Run `npm run gen:site` after catalog or locale edits.

## Current tools

- [AI Output Cleaner](./ai-output-cleaner/) — strip invisible Unicode and markdown junk from AI paste
- [AI-to-Docs Rich-Text Cleaner](./ai-to-docs-cleaner/) — copy ChatGPT Markdown to Docs/Word as clean rich text (no gray background)
- [Hidden Char Inspector](./hidden-char-inspector/) — highlight zero-width spaces and invisible Unicode before stripping
- [Token Cost Calculator](./token-cost-calculator/) — count ChatGPT tokens locally and estimate Claude / Gemini API cost
- [Extract JSON from ChatGPT](./ai-json-fixer/) — pull fenced JSON from AI paste, fix trailing commas / smart quotes, validate locally
- [Strip AI Citations & Footnotes](./citation-stripper/) — remove `[1]` markers, footnotes, and Sources lists from AI paste
- [Format LinkedIn & X Posts](./social-post-packager/) — strip markdown, join soft breaks, live character count vs platform limits
- [Convert AI Markdown Tables to CSV](./ai-table-csv/) — GFM / csv fences from chat paste → comma CSV
- [Diff Two Prompts – What Changed](./prompt-diff/) — line-based unified diff of two prompts or replies
- [Extract Action Items from Meeting Notes](./meeting-actions/) — pattern-based checklist / Action: / Next steps extraction
- [Format AI Drafts for Email Replies](./email-reply-packager/) — strip markdown, join soft breaks, drop reply quotes
- Localized pages (`/de/`, `/ja/`, `/es/`, `/pt-br/`, `/fr/`) — all tools (interactive UI for Table CSV / Prompt Diff / Email Packager; other locales clone EN UI with localized SEO/chrome). Meeting Actions matchers stay English.
- [Privacy](./privacy/) — local-first processing notes and `SITE_ORIGIN` / ads-placeholder honesty
- [PDF Line-Break Fixer](./pdf-line-break-fixer/) — join mid-sentence PDF wraps; keep real paragraphs
- [CSV/Spreadsheet Sanitizer](./csv-sanitizer/) — fix delimiters, smart quotes, duplicates, and dates locally
- [Bulk Image Converter](./image-converter/) — HEIC / WebP / AVIF → JPG or PNG, unlimited local batch
- [Strict File-Size Compressor](./size-compressor/) — compress images to under an exact byte/KB/MB limit
- [Subtitle Cleaner / Shifter / Formatter](./subtitle-formatter/) — strip, shift, convert SRT/VTT, or time a transcript
- [Safe-Zone Overlay Previewer](./safe-zone-preview/) — TikTok / Reels / Shorts UI safe-zone guides on local media
- [Grid & Carousel Splitter](./grid-splitter/) — split one image into carousel slides or a profile grid ZIP
- [Multi-Time-Zone Overlap Finder](./timezone-overlap/) — overlapping work/awake hours across cities + copy invite
- [Receipt & Bill Splitter](./receipt-splitter/) — proportional tax/tip split with group-chat summary
- [Column-to-Comma List Converter](./column-list/) — paste a column into a quoted SQL/CC/form list
- [Duplicate Line Remover & Sorter](./dedupe-sort/) — merge lists, strip dupes/blanks, sort A→Z or by length
- [Add Prefix / Suffix to Every Line](./line-wrap/) — wrap lines in quotes, HTML tags, or paths
- [Email & Phone Extractor](./email-phone-extract/) — pull emails and phones from messy paste
- [URL / Domain Extractor](./url-extract/) — harvest URLs, strip tracking, or list domains
- [Number & Price Extractor](./number-extract/) — extract currency amounts with per-currency totals

## Develop

```bash
npm install
npm run gen:site      # nav/SEO/locales/sitemap from catalog + locales/*.json
npm run dev
```

## Test (TDD gate)

```bash
npm test
npm run test:coverage   # requires 100% on src/lib/**
```

## Build & deploy

```bash
npm run build
npm run deploy          # needs wrangler login
```

Processing stays in the browser; deploys are static assets only.
