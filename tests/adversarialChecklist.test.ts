/**
 * Upfront adversarial checklist for AI Output Cleaner.
 * Classes covered in one suite so we don't discover holes serially.
 */
import { describe, expect, it } from "vitest";
import {
  cleanAiOutput,
  isSafeHref,
  normalizeMdDestination,
} from "../src/lib/aiCleaner";

function html(input: string): string {
  return cleanAiOutput(input, { mode: "html" }).text;
}

function plain(input: string): string {
  return cleanAiOutput(input, { mode: "plain" }).text;
}

describe("checklist: href / mailto security", () => {
  it.each([
    ["javascript:alert(1)", false],
    ["JAVASCRIPT:alert(1)", false],
    ["data:text/html,hi", false],
    ["vbscript:msgbox(1)", false],
    ["//evil.example", false],
    ["https:example.com", false],
    ["https:/example.com", false],
    ["ftp://files.example", false],
    ["https://example.com/a b", false],
    ["https://example.com/a\nb", false],
    ["mailto:a@b.com%0aBcc:evil@x.com", false],
    ["mailto:a@b.com%0dCc:evil@x.com", false],
    ["mailto:a@b.com%09x", false],
    ["mailto:a@b.com%250aBcc:evil@x.com", false],
    ["mailto:a@b.com%C2%85Bcc:evil@x.com", false],
    ["mailto:a@b.com\u0085Bcc:x@y.com", false],
    ["mailto:a@b.com\u2028Bcc:x@y.com", false],
    ["https://example.com", true],
    ["http://example.com/path?x=1&y=2", true],
    ["mailto:hi@example.com", true],
    ["mailto:a@b.com?subject=Hello%20World", true],
    ["mailto:victim@example.com?bcc=attacker@evil.com", false],
    ["mailto:victim@example.com?cc=attacker@evil.com", false],
    ["mailto:victim@example.com?BCC=attacker@evil.com", false],
    ["mailto:?bcc=attacker@evil.com", false],
    ["mailto:victim@example.com?%62cc=attacker@evil.com", false],
    ["mailto:v@e.com?c%C2%ADc=a@e.com", false],
    ["mailto:v@e.com?\u200Ccc=a@e.com", false],
    ["mailto:v@e.com?subject=hi;bcc=a@e.com", false],
    ["mailto:v@e.com?to=a@e.com", false],
    ["mailto:v@e.com?%74o=a@e.com", false],
    ["mailto:a@b.com?subject=hi&&x=1", true],
    ["mailto:a@b.com?%ZZ=1", false],
  ] as const)("isSafeHref(%j) → %s", (href, expected) => {
    expect(isSafeHref(href)).toBe(expected);
  });

  it("fails closed on over-encoded mailto past decode cap", () => {
    let deeplyEncoded = "user@example.com";
    for (let i = 0; i < 10; i += 1) {
      deeplyEncoded = encodeURIComponent(deeplyEncoded);
    }
    expect(isSafeHref(`mailto:${deeplyEncoded}`)).toBe(false);
  });

  it("html mode never emits javascript/data anchors", () => {
    const out = html(
      "[x](javascript:alert(1)) [y](data:text/html,hi) [z](https://ok.example)",
    );
    expect(out).not.toMatch(/javascript:/i);
    expect(out).not.toMatch(/data:/i);
    expect(out).toContain('href="https://ok.example"');
    expect(out).toContain("rel=\"noopener noreferrer\"");
  });

  it("escapes raw HTML tags so script/img markup cannot execute", () => {
    const out = html(
      '<script>alert(1)</script><img src=x onerror=alert(1)>Hello',
    );
    expect(out).not.toMatch(/<script/i);
    expect(out).not.toMatch(/<img/i);
    expect(out).toContain("&lt;script&gt;");
    expect(out).toContain("&lt;img");
    expect(out).toContain("Hello");
  });
});

describe("checklist: destination normalization", () => {
  it("strips titles and angle brackets", () => {
    expect(normalizeMdDestination('https://example.com "Docs"')).toBe(
      "https://example.com",
    );
    expect(normalizeMdDestination("<https://example.com>")).toBe(
      "https://example.com",
    );
  });

  it("html accepts titled and angled destinations", () => {
    expect(html('[docs](https://example.com "Docs")')).toContain(
      'href="https://example.com"',
    );
    expect(html("[docs](<https://example.com>)")).toContain(
      'href="https://example.com"',
    );
    expect(html('[x](https://example.com "t) y")')).toContain(
      'href="https://example.com"',
    );
    expect(html("[x](https://example.com 'Docs')")).toContain(
      'href="https://example.com"',
    );
    expect(html("[x](https://example.com 't) y')")).toContain(
      'href="https://example.com"',
    );
    expect(html("[x](<https://example.com/a)b>)")).toContain(
      'href="https://example.com/a)b"',
    );
  });

  it("does not parse backslash-escaped link/image markers", () => {
    expect(plain("\\[x](https://example.com)")).toContain("[x](https://example.com)");
    expect(html("\\[x](https://example.com)")).not.toContain("<a ");
    expect(html("!\\[x](https://example.com)")).not.toContain("<a ");
  });

  it("supports nested parentheses in destinations", () => {
    expect(
      plain("See [wiki](https://en.wikipedia.org/wiki/Foo_(bar)) now"),
    ).toBe("See wiki now");
  });
});

describe("checklist: unicode / whitespace", () => {
  it("strips ZWSP but preserves ZWJ/ZWNJ", () => {
    const zwsp = cleanAiOutput("a\u200Bb", { mode: "plain" });
    expect(zwsp.text).toBe("ab");
    expect(zwsp.removedInvisibleCount).toBe(1);

    expect(plain("👨\u200D👩")).toContain("\u200D");
    expect(plain("می\u200Cخواهم")).toContain("\u200C");
  });

  it("counts NBSP replacements and normalizes CRLF", () => {
    const nbsp = cleanAiOutput("a\u00A0b", { mode: "plain" });
    expect(nbsp.text).toBe("a b");
    expect(nbsp.removedInvisibleCount).toBe(1);
    expect(plain("a\r\n\r\n\r\n\r\nb")).toBe("a\n\nb");
  });

  it("treats whitespace-only input as empty", () => {
    expect(html("   \t  ")).toBe("");
    expect(plain("\n\n")).toBe("");
  });
});

describe("checklist: no content corruption", () => {
  it("preserves math and identifiers", () => {
    expect(plain("2 * 3 * 4")).toBe("2 * 3 * 4");
    expect(plain("2*3*4")).toBe("2*3*4");
    expect(plain("x**2 + y**2")).toBe("x**2 + y**2");
    expect(plain("call __init__ and get_user_name")).toBe(
      "call __init__ and get_user_name",
    );
    expect(plain("ｘ**２ + ｙ**２")).toBe("ｘ**２ + ｙ**２");
    expect(plain("２*３*４")).toBe("２*３*４");
    expect(html("O(n**2)")).toContain("O(n**2)");
    expect(html("O(n**2)")).not.toContain("<strong>");
  });

  it("still applies intentional emphasis", () => {
    expect(plain("**Bold** and *italic*")).toBe("Bold and italic");
    expect(html("**Bold** and *italic*")).toContain("<strong>Bold</strong>");
    expect(html("**Bold** and *italic*")).toContain("<em>italic</em>");
  });

  it("protects inline code and fences from link/emphasis parsing", () => {
    expect(plain("`[docs](https://example.com)` and `**literal**`")).toBe(
      "`[docs](https://example.com)` and `**literal**`",
    );
    const codeHtml = html("`[docs](https://example.com)` and `*x*`");
    expect(codeHtml).toContain("<code>[docs](https://example.com)</code>");
    expect(codeHtml).toContain("<code>*x*</code>");
    expect(codeHtml).not.toContain("<a ");

    const fence = plain("```js\nconst get_user_name = 1\n```");
    expect(fence).toContain("const get_user_name = 1");
  });

  it("does not inject code tags into href attributes", () => {
    const out = html("[click](https://example.com/`x`)");
    expect(out).toContain('href="https://example.com/x"');
    expect(out).not.toContain("href=\"https://example.com/<code>");
  });

  it("handles images and linked images without wrong anchors", () => {
    expect(html("![diagram](https://cdn.example/img.png)")).not.toContain("<a ");
    expect(html("![Q&A](https://cdn.example/a.png)")).toContain("Q&amp;A");
    expect(html("![Q&A](https://cdn.example/a.png)")).not.toContain("&amp;amp;");
    const linked = html(
      "[![chart](https://img.example/a.png)](https://link.example)",
    );
    expect(linked).toContain('href="https://link.example"');
    expect(linked).not.toContain("img.example");
  });

  it("keeps list runs when mixed with headings", () => {
    expect(html("- a\n- b\n# c")).toBe(
      "<ul><li>a</li><li>b</li></ul><h1>c</h1>",
    );
    expect(html("- # Title")).toBe("<ul><li># Title</li></ul>");
  });

  it("splits ordered and unordered list runs", () => {
    expect(html("1. first\n- second\n2. third")).toBe(
      '<ol><li>first</li></ol><ul><li>second</li></ul><ol start="2"><li>third</li></ol>',
    );
  });

  it("keeps empty list items inside the list", () => {
    expect(html("- alpha\n- \n- gamma")).toBe(
      "<ul><li>alpha</li><li></li><li>gamma</li></ul>",
    );
    expect(html("1. alpha\n2. \n3. gamma")).toBe(
      "<ol><li>alpha</li><li></li><li>gamma</li></ol>",
    );
    expect(plain("- alpha\n- \n- gamma")).toBe("alpha\n\ngamma");
  });

  it("respects backslash-escaped parens in destinations", () => {
    expect(plain("[x](https://example.com/foo\\)bar)")).toBe("x");
    expect(html("[x](https://example.com/foo\\)bar)")).toContain(
      'href="https://example.com/foo)bar"',
    );
  });

  it("respects escaped brackets in link labels", () => {
    expect(html("[foo\\](bar)](https://example.com)")).toContain(
      'href="https://example.com"',
    );
  });

  it("flattens images inside link labels to alt text", () => {
    const out = html(
      "[![a](https://img.example/a.png) ![b](https://img.example/b.png)](https://ok.example)",
    );
    expect(out).toContain('href="https://ok.example"');
    expect(out).toContain(">a b</a>");
    expect(out).not.toContain("img.example");
  });

  it("flattens nested links inside link labels to their text", () => {
    const out = html("[[inner](https://x.example)](https://ok.example)");
    expect(out).toContain('href="https://ok.example"');
    expect(out).toContain(">inner</a>");
    expect(out).not.toContain("x.example");
  });

  it("aligns heading levels h1–h6 and strikethrough", () => {
    expect(html("#### Deep")).toBe("<h4>Deep</h4>");
    expect(html("~~gone~~")).toContain("<del>gone</del>");
    expect(plain("~~gone~~")).toBe("gone");
  });

  it("does not double-escape rejected relative link labels with emphasis", () => {
    const out = html("[**docs**](/path)");
    expect(out).toContain("<strong>docs</strong>");
    expect(out).not.toContain("&lt;strong&gt;");
  });

  it("does not mutate asterisks inside hrefs", () => {
    const out = html("[x](https://example.com/*a*)");
    expect(out).toContain('href="https://example.com/*a*"');
    expect(out).not.toContain('href="https://example.com/<em>');
  });
});

describe("checklist: escaping", () => {
  it("escapes raw HTML from input", () => {
    const out = html("Hello <script>alert(1)</script> **x**");
    expect(out).not.toContain("<script>");
    expect(out).toContain("&lt;script&gt;");
    expect(out).toContain("<strong>x</strong>");
  });
});

describe("checklist: loose lists / fences / escapes (iter1)", () => {
  it("keeps blank-separated list items in one list", () => {
    expect(html("1. alpha\n\n2. beta")).toBe(
      "<ol><li>alpha</li><li>beta</li></ol>",
    );
    expect(html("- alpha\n\n- beta")).toBe(
      "<ul><li>alpha</li><li>beta</li></ul>",
    );
  });

  it("renders fenced code as pre/code", () => {
    const out = html("Before\n\n```js\nconst x = 1\n```\n\nAfter");
    expect(out).toContain("<pre><code>");
    expect(out).toContain("const x = 1");
    expect(out).not.toMatch(/<p>```/);
  });

  it("honors backslash-escaped emphasis and strike markers", () => {
    expect(plain("\\*not italic\\*")).toBe("*not italic*");
    expect(html("\\*not italic\\*")).not.toContain("<em>");
    expect(html("\\*not italic\\*")).toContain("*not italic*");
    expect(plain("\\~~gone\\~~")).toBe("~~gone~~");
    expect(html("\\~~gone\\~~")).not.toContain("<del>");
  });

  it("does not parse thematic breaks as lists", () => {
    expect(html("* * *")).toBe("<hr>");
    expect(html("- - -")).toBe("<hr>");
    expect(plain("* * *")).toBe("* * *");
    expect(plain("- - -")).toBe("- - -");
  });

  it("protects indented code from emphasis and links", () => {
    expect(html("    **should be literal**")).not.toContain("<strong>");
    expect(plain("    **should be literal**")).toContain("**should be literal**");
    expect(html("    [docs](https://example.com)")).not.toContain("<a ");
  });

  it("emits ol start from the first marker number", () => {
    expect(html("5. fifth\n6. sixth")).toMatch(/<ol[^>]*start="5"/);
  });

  it("rejects format controls in http and mailto hrefs", () => {
    expect(isSafeHref("https://example.com/\u200Dx")).toBe(false);
    expect(isSafeHref("https://example.com/\u200Cx")).toBe(false);
    expect(html("[x](https://example.com/\u200Dx)")).not.toContain("<a ");
    expect(isSafeHref("mailto:a@b\u200D.com")).toBe(false);
    expect(html("[mail](mailto:a@b\u200D.com)")).not.toContain("<a ");
  });

  it("strips blockquote markers in plain mode", () => {
    expect(plain("> quoted **bold**")).toBe("quoted bold");
  });

  it("keeps blank-separated indented code as one block", () => {
    const out = html("    line1\n\n    line2");
    expect(out).toContain("<pre><code>");
    expect(out).toContain("line1\n\nline2");
    expect(out).not.toContain("<strong>");
  });

  it("ends indented code when the next line is not indented", () => {
    const out = html("    code\npara **x**");
    expect(out).toContain("<pre><code>code</code></pre>");
    expect(out).toContain("<strong>x</strong>");
  });

  it("protects tab-indented code like 4-space", () => {
    expect(html("\t**literal**")).not.toContain("<strong>");
    expect(plain("\t**literal**")).toContain("**literal**");
  });


  it("ends a list before a thematic break after a blank line", () => {
    expect(html("1. alpha\n\n* * *")).toBe("<ol><li>alpha</li></ol><hr>");
  });

  it("ends a list before a blank-separated opposite list type", () => {
    expect(html("1. alpha\n\n- beta")).toBe(
      "<ol><li>alpha</li></ol><ul><li>beta</li></ul>",
    );
  });

  it("breaks a paragraph run when a list starts on the next line", () => {
    expect(html("para\n- item")).toBe(
      "<p>para</p><ul><li>item</li></ul>",
    );
  });
});

describe("checklist: emphasis / quotes / nested lists (iter2)", () => {
  it("does not double-wrap indented fences", () => {
    expect(html("    ```\n    x\n    ```")).toBe("<pre><code>x</code></pre>");
  });

  it("rejects percent-encoded format controls in https hrefs", () => {
    expect(isSafeHref("https://example.com/%E2%80%8D")).toBe(false);
    expect(isSafeHref("https://example.com/%E2%80%8B")).toBe(false);
    expect(html("[x](https://example.com/%E2%80%8D)")).not.toContain("<a ");
    expect(isSafeHref("https://example.com/%ZZ")).toBe(false);
    let nested = "\u200D";
    for (let i = 0; i < 10; i += 1) {
      nested = encodeURIComponent(nested);
    }
    expect(isSafeHref(`https://example.com/${nested}`)).toBe(false);
  });


  it("supports nested, triple, and adjacent asterisk emphasis", () => {
    expect(html("**bold *and* bold**")).toContain(
      "<strong>bold <em>and</em> bold</strong>",
    );
    expect(html("***x***")).toContain("<strong><em>x</em></strong>");
    expect(html("**a****b**")).toBe(
      "<p><strong>a</strong><strong>b</strong></p>",
    );
  });

  it("keeps indented child list items out of indented-code blocks", () => {
    const out = html("- a\n    - b");
    expect(out).not.toContain("<pre>");
    expect(out).toMatch(/<li>[^<]*b/);
  });

  it("renders blockquotes in html mode", () => {
    const out = html("> quoted **bold**");
    expect(out).not.toContain("&gt;");
    expect(out).toContain("<blockquote>");
    expect(out).toContain("<strong>bold</strong>");
  });
});

describe("checklist: fences / inline code (iter3)", () => {
  it("supports multi-backtick inline code spans", () => {
    expect(html("use ``code`` here")).toContain("<code>code</code>");
    expect(html("use ``code`with`tick`` here")).toContain(
      "<code>code`with`tick</code>",
    );
    expect(plain("use ``code`with`tick`` here")).toContain("code`with`tick");
    // Leading/trailing spaces inside the span are stripped when both exist.
    expect(html("`` `tick` ``")).toContain("<code>`tick`</code>");
    expect(plain("`` `tick` ``")).toMatch(/``? ?`tick` ?``?/);
    // Unclosed opener stays literal.
    expect(plain("see `not closed")).toContain("`not closed");
  });

  it("treats unclosed fences as code through EOF", () => {
    const out = html("```\n**not bold**\n[x](https://example.com)");
    expect(out).not.toContain("<strong>");
    expect(out).not.toContain("<a ");
    expect(out).toMatch(/<pre><code>[\s\S]*\*\*not bold\*\*/);
  });
});

describe("checklist: fence line-start / close length (iter4)", () => {
  it("treats mid-line ``` spans as inline code, not fences", () => {
    const out = html("use ```code``` here");
    expect(out.replace(/<[^>]+>/g, "")).toContain("code");
    expect(out).not.toMatch(/<pre><code><\/code><\/pre>/);
    expect(out).not.toMatch(/<p>[^<]*<pre>/);
  });

  it("does not open a fence after a non-fence prefix on the same line", () => {
    const out = html("\\```\nnot fence");
    expect(out).not.toMatch(/<pre><code>not fence/);
    expect(out).toMatch(/not fence/);
  });

  it("does not let mid-paragraph ``` fence the following lines", () => {
    const out = html("before ```\n**should stay bold if not fenced**\n```");
    expect(out).toContain("<strong>should stay bold if not fenced</strong>");
    expect(out).not.toMatch(/<p>before <pre>/);
  });

  it("accepts closing fences longer than the opener", () => {
    const out = html("```\ncode\n````");
    expect(out).toContain("<pre><code>code</code></pre>");
    const outside = out.replace(/<pre><code>[\s\S]*?<\/code><\/pre>/g, "");
    expect(outside).not.toContain("`");
  });
});

describe("checklist: indented code vs thematic breaks (iter5)", () => {
  it("keeps indented thematic-break lookalikes inside code blocks", () => {
    expect(html("    * * *")).toContain("<pre><code>");
    expect(html("    * * *")).toContain("* * *");
    expect(html("    * * *")).not.toContain("<hr>");
    expect(html("    - - -")).not.toContain("<hr>");
    expect(html("\t* * *")).not.toContain("<hr>");
    expect(html("    line1\n    * * *\n    line3")).toBe(
      "<pre><code>line1\n* * *\nline3</code></pre>",
    );
    expect(html("    line1\n    - - -\n    line3")).toBe(
      "<pre><code>line1\n- - -\nline3</code></pre>",
    );
  });
});

describe("checklist: NBSP indent / nested quotes / empty sinks (edge1)", () => {
  it("does not treat NBSP-family indent as indented code", () => {
    expect(html("\u00A0\u00A0\u00A0\u00A0**bold**")).toContain(
      "<strong>bold</strong>",
    );
    expect(html("\u00A0\u00A0\u00A0\u00A0**bold**")).not.toContain("<pre>");
    expect(plain("\u00A0\u00A0\u00A0\u00A0**bold**")).toBe("bold");
    expect(html("\u2007\u2007\u2007\u2007**x**")).toContain("<strong>x</strong>");
    expect(html("\u202F\u202F\u202F\u202F**x**")).toContain("<strong>x</strong>");
  });

  it("handles nested blockquote markers", () => {
    const out = html("> outer\n>> inner");
    expect(out).toContain("<blockquote>");
    expect(out).not.toMatch(/<p>&gt;&gt;/);
    expect(out).toContain("inner");
    expect(plain("> outer\n> > inner")).toBe("outer\ninner");
  });

  it("re-collapses blanks after empty image/link sinks", () => {
    expect(plain("Text\n\n![](https://cdn.example/a.png)\n\nMore")).toBe(
      "Text\n\nMore",
    );
    expect(plain("Text\n\n[](https://example.com)\n\nMore")).toBe("Text\n\nMore");
    const emptyImg = html("![](https://cdn.example/a.png)");
    expect(emptyImg.length).toBeGreaterThan(0);
    expect(emptyImg).not.toMatch(/cdn\.example/);
  });
});

describe("checklist: deep nests / entities / strike tilde (edge2)", () => {
  it("keeps deep nested lists out of indented-code blocks", () => {
    expect(html("- a\n  - b\n    - c\n      - d")).not.toContain("<pre>");
    expect(html("- a\n  - b\n    - c\n      - d")).toMatch(/<li>[^<]*d/);
    expect(html("- a\n    - b\n        - c")).not.toContain("<pre>");
    expect(html("- a\n\t- b\n\t\t- c")).not.toContain("<pre>");
    expect(html("- a\n    - b\n        - c\n        still here\n- e")).not.toContain(
      "<pre>",
    );
    expect(plain("- a\n  - b\n    - c\n      - d")).toBe("a\nb\nc\nd");
    expect(html("1. a\n   1. b\n      1. c")).not.toContain("<pre>");
  });

  it("decodes &amp; in link destinations once", () => {
    const out = html("[x](https://example.com/?a=1&amp;b=2)");
    expect(out).toContain('href="https://example.com/?a=1&amp;b=2"');
    expect(out).not.toContain("&amp;amp;");
    expect(html("[x](https://example.com/&#x2f;a)")).toContain(
      'href="https://example.com//a"',
    );
    expect(html("[x](https://example.com/&#47;b)")).toContain(
      'href="https://example.com//b"',
    );
    // Out-of-range code points stay literal (not turned into replacement chars).
    expect(normalizeMdDestination("https://example.com/&#x110000;")).toContain(
      "&#x110000;",
    );
    expect(normalizeMdDestination("https://example.com/&#1114112;")).toContain(
      "&#1114112;",
    );
  });


  it("still allows indented code after a normal paragraph", () => {
    expect(html("para\n\n    **literal**")).toContain("<pre><code>");
    expect(html("para\n\n    **literal**")).not.toContain("<strong>");
    // Immediate (no blank) paragraph lookback still permits indented code.
    expect(html("para\n    **literal**")).toContain("<pre><code>");
    expect(html("para\n    **literal**")).not.toContain("<strong>");
  });



  it("allows a single ~ inside strikethrough", () => {
    expect(html("~~file~.bak~~")).toContain("<del>file~.bak</del>");
    expect(plain("~~file~.bak~~")).toBe("file~.bak");
  });
});

describe("checklist: invisible-strip href phishing (edge3)", () => {
  it("does not turn ZWSP/soft-hyphen/bidi-stripped destinations into anchors", () => {
    const zwspHost = "https://paypal.com\u200B.evil.com";
    expect(isSafeHref(zwspHost)).toBe(false);
    expect(html(`[login](${zwspHost})`)).not.toContain("<a ");
    expect(html(`[login](${zwspHost})`)).not.toMatch(/evil\.com/);

    const shyHost = "https://paypal.com\u00AD.evil.com";
    expect(html(`[login](${shyHost})`)).not.toContain("<a ");

    const userinfo = "https://paypal.com\u200B@evil.com/login";
    expect(html(`[login](${userinfo})`)).not.toContain("<a ");

    const bidi = "https://paypal.com\u202E.evil.com";
    expect(html(`[login](${bidi})`)).not.toContain("<a ");
  });
});

describe("checklist: http(s) userinfo phishing (edge4)", () => {
  it("rejects plain userinfo hosts and does not emit anchors", () => {
    expect(isSafeHref("https://paypal.com@evil.com/login")).toBe(false);
    expect(isSafeHref("https://paypal.com:password@evil.com/")).toBe(false);
    expect(isSafeHref("https://user:pass@example.com")).toBe(false);
    expect(html("[login](https://paypal.com@evil.com/login)")).not.toContain(
      "<a ",
    );
    expect(html("[login](<https://paypal.com@evil.com>)")).not.toContain("<a ");
    expect(isSafeHref("https://example.com/@user")).toBe(true);
    expect(isSafeHref("https://example.com/?q=a@b.com")).toBe(true);
    expect(html("[x](https://example.com/@user)")).toContain("<a ");
  });
});











