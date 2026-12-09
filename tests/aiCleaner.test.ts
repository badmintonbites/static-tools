import { describe, expect, it } from "vitest";
import {
  cleanAiOutput,
  extractMdDestination,
  isSafeHref,
  normalizeMdDestination,
} from "../src/lib/aiCleaner";

describe("isSafeHref", () => {
  it("allows http, https, and mailto", () => {
    expect(isSafeHref("https://example.com/path?x=1&y=2")).toBe(true);
    expect(isSafeHref("http://example.com")).toBe(true);
    expect(isSafeHref("mailto:hi@example.com")).toBe(true);
  });

  it("rejects javascript, data, and protocol-relative tricks", () => {
    expect(isSafeHref("javascript:alert(1)")).toBe(false);
    expect(isSafeHref("JAVASCRIPT:alert(1)")).toBe(false);
    expect(isSafeHref(" javaScript:alert(1)")).toBe(false);
    expect(isSafeHref("data:text/html,hi")).toBe(false);
    expect(isSafeHref("vbscript:msgbox(1)")).toBe(false);
    expect(isSafeHref("//evil.example")).toBe(false);
    expect(isSafeHref("")).toBe(false);
    expect(isSafeHref("not a url")).toBe(false);
    expect(isSafeHref("ftp://files.example")).toBe(false);
    expect(isSafeHref("https://example.com/a b")).toBe(false);
    expect(isSafeHref("https://example.com/a\nb")).toBe(false);
    expect(isSafeHref("http://")).toBe(false);
    expect(isSafeHref("notaurl")).toBe(false);
    expect(isSafeHref("mailto:a@b.com%0aBcc:evil@x.com")).toBe(false);
    expect(isSafeHref("mailto:a@b.com%0dCc:evil@x.com")).toBe(false);
    expect(isSafeHref("mailto:a@b.com%09x")).toBe(false);
    expect(isSafeHref("mailto:a@b.com%")).toBe(false);
    expect(isSafeHref("mailto:a@b.com%250aBcc:evil@x.com")).toBe(false);
    expect(isSafeHref("mailto:a@b.com%252525250aBcc:evil@x.com")).toBe(false);
    expect(isSafeHref("mailto:a@b.com?subject=Hello%20World")).toBe(true);
    expect(isSafeHref("https:example.com")).toBe(false);
    expect(isSafeHref("https:/example.com")).toBe(false);
    expect(
      isSafeHref("mailto:victim@example.com%C2%85Bcc:attacker@evil.com"),
    ).toBe(false);
    expect(isSafeHref("mailto:a@b.com\u0085Bcc:x@y.com")).toBe(false);
    let deeplyEncoded = "user@example.com";
    for (let i = 0; i < 10; i += 1) {
      deeplyEncoded = encodeURIComponent(deeplyEncoded);
    }
    expect(isSafeHref(`mailto:${deeplyEncoded}`)).toBe(false);
  });
});

describe("normalizeMdDestination", () => {
  it("strips titles and angle brackets", () => {
    expect(normalizeMdDestination('https://example.com "Docs"')).toBe(
      "https://example.com",
    );
    expect(normalizeMdDestination("<https://example.com>")).toBe(
      "https://example.com",
    );
  });
});

describe("extractMdDestination", () => {
  it("supports nested parentheses in destinations", () => {
    const input = "(https://en.wikipedia.org/wiki/Foo_(bar))";
    expect(extractMdDestination(input, 0)).toEqual({
      dest: "https://en.wikipedia.org/wiki/Foo_(bar)",
      end: input.length - 1,
    });
  });

  it("returns null for unbalanced destinations", () => {
    expect(extractMdDestination("(https://example.com", 0)).toBeNull();
    expect(extractMdDestination("https://example.com)", 0)).toBeNull();
  });
});

describe("cleanAiOutput", () => {
  it("strips invisible unicode and counts NBSP replacements", () => {
    const result = cleanAiOutput("Hi\u200B there\u00A0friend", { mode: "plain" });
    expect(result.text).toBe("Hi there friend");
    expect(result.removedInvisibleCount).toBe(2);
  });

  it("normalizes CRLF before collapsing blank lines", () => {
    const result = cleanAiOutput("a\r\n\r\n\r\n\r\nb", { mode: "plain" });
    expect(result.text).toBe("a\n\nb");
  });

  it("trims trailing spaces and collapses excess blank lines", () => {
    const input = "Line one  \n\n\n\nLine two\t";
    const result = cleanAiOutput(input, { mode: "plain" });
    expect(result.text).toBe("Line one\n\nLine two");
  });

  it("plain mode strips common markdown markers but keeps inline code fences", () => {
    const input = "**Bold** and *italic* and `code` plus ~~strike~~";
    const result = cleanAiOutput(input, { mode: "plain" });
    expect(result.text).toBe("Bold and italic and `code` plus strike");
  });

  it("plain mode strips markdown headings and list markers", () => {
    const input = "# Title\n## Sub\n- item one\n* item two\n1. item three";
    const result = cleanAiOutput(input, { mode: "plain" });
    expect(result.text).toBe("Title\nSub\nitem one\nitem two\nitem three");
  });

  it("plain mode converts markdown links to label only", () => {
    const result = cleanAiOutput("See [docs](https://example.com) now", {
      mode: "plain",
    });
    expect(result.text).toBe("See docs now");
  });

  it("plain mode keeps nested-paren link destinations intact for labels", () => {
    const result = cleanAiOutput(
      "See [wiki](https://en.wikipedia.org/wiki/Foo_(bar)) now",
      { mode: "plain" },
    );
    expect(result.text).toBe("See wiki now");
  });

  it("plain mode keeps image alt text and drops the image URL", () => {
    const result = cleanAiOutput("Look ![chart](https://example.com/a.png) end", {
      mode: "plain",
    });
    expect(result.text).toBe("Look chart end");
  });

  it("plain mode preserves identifiers with underscores and asterisks", () => {
    const result = cleanAiOutput(
      "2 * 3 = 6 and file_name and get_user_name",
      { mode: "plain" },
    );
    expect(result.text).toBe("2 * 3 = 6 and file_name and get_user_name");
  });

  it("plain mode preserves spaced and unspaced multiplication asterisks", () => {
    expect(cleanAiOutput("2 * 3 * 4", { mode: "plain" }).text).toBe("2 * 3 * 4");
    expect(cleanAiOutput("2*3*4", { mode: "plain" }).text).toBe("2*3*4");
    expect(cleanAiOutput("x**2 + y**2", { mode: "plain" }).text).toBe("x**2 + y**2");
    expect(cleanAiOutput("ｘ**２ + ｙ**２", { mode: "plain" }).text).toBe(
      "ｘ**２ + ｙ**２",
    );
    expect(cleanAiOutput("２*３*４", { mode: "plain" }).text).toBe("２*３*４");
  });

  it("plain mode unwraps linked images to alt text", () => {
    const result = cleanAiOutput(
      "[![chart](https://img.example/a.png)](https://link.example)",
      { mode: "plain" },
    );
    expect(result.text).toBe("chart");
  });

  it("plain mode leaves unmatched emphasis markers alone", () => {
    const result = cleanAiOutput("This is *not closed", { mode: "plain" });
    expect(result.text).toBe("This is *not closed");
  });

  it("plain mode preserves fenced code bodies", () => {
    const input = "Intro\n\n```python\ndef get_user_name():\n    return 1\n```\n";
    const result = cleanAiOutput(input, { mode: "plain" });
    expect(result.text).toContain("```python\ndef get_user_name():\n    return 1\n```");
  });

  it("html mode converts markdown to simple HTML", () => {
    const result = cleanAiOutput("Hello **world**\n\nNext paragraph", {
      mode: "html",
    });
    expect(result.text).toContain("<strong>world</strong>");
    expect(result.text).toContain("<p>");
    expect(result.text).not.toContain("**");
  });

  it("html mode converts unordered and ordered lists", () => {
    const unordered = cleanAiOutput("- alpha\n- beta", { mode: "html" });
    expect(unordered.text).toBe("<ul><li>alpha</li><li>beta</li></ul>");

    const ordered = cleanAiOutput("1. one\n2. two", { mode: "html" });
    expect(ordered.text).toBe("<ol><li>one</li><li>two</li></ol>");
  });

  it("html mode converts headings without wrapping them in paragraphs", () => {
    const result = cleanAiOutput("# Title", { mode: "html" });
    expect(result.text).toBe("<h1>Title</h1>");
    expect(result.text).not.toContain("<p>");
    expect(cleanAiOutput("#### Deep", { mode: "html" }).text).toBe(
      "<h4>Deep</h4>",
    );
  });

  it("html mode does not nest headings inside paragraphs", () => {
    const result = cleanAiOutput("para\n# Title", { mode: "html" });
    expect(result.text).toBe("<p>para</p><h1>Title</h1>");
  });

  it("html mode supports asterisk emphasis, code, and safe links", () => {
    const result = cleanAiOutput(
      "Use *em* and **strong** plus `code` and [docs](https://example.com)",
      { mode: "html" },
    );
    expect(result.text).toContain("<em>em</em>");
    expect(result.text).toContain("<strong>strong</strong>");
    expect(result.text).toContain("<code>code</code>");
    expect(result.text).toContain(
      '<a href="https://example.com" rel="noopener noreferrer">docs</a>',
    );
  });

  it("html mode keeps underscores and dunders intact", () => {
    const result = cleanAiOutput(
      "call get_user_name and __init__ and [x](https://example.com/a_b)",
      { mode: "html" },
    );
    expect(result.text).toContain("get_user_name");
    expect(result.text).toContain("__init__");
    expect(result.text).toContain('href="https://example.com/a_b"');
  });

  it("html mode does not mutate asterisks inside hrefs", () => {
    const result = cleanAiOutput("[x](https://example.com/*a*)", { mode: "html" });
    expect(result.text).toContain('href="https://example.com/*a*"');
    expect(result.text).not.toContain("href=\"https://example.com/<em>");
  });

  it("plain mode keeps python dunders", () => {
    const result = cleanAiOutput("call __init__ now", { mode: "plain" });
    expect(result.text).toBe("call __init__ now");
  });

  it("html mode drops javascript and data links to labels only", () => {
    const result = cleanAiOutput(
      "[x](javascript:alert(1)) and [y](data:text/html,hi)",
      { mode: "html" },
    );
    expect(result.text).not.toContain("javascript:");
    expect(result.text).not.toContain("data:");
    expect(result.text).not.toContain("<a ");
    expect(result.text).toContain("x");
    expect(result.text).toContain("y");
  });

  it("html mode does not turn images into anchors", () => {
    const result = cleanAiOutput("![diagram](https://cdn.example.com/img.png)", {
      mode: "html",
    });
    expect(result.text).not.toContain("<a ");
    expect(result.text).toContain("diagram");
  });

  it("html mode escapes image alts once", () => {
    const result = cleanAiOutput("![Q&A results](https://cdn.example/a.png)", {
      mode: "html",
    });
    expect(result.text).toContain("Q&amp;A results");
    expect(result.text).not.toContain("&amp;amp;");
  });

  it("html mode keeps emphasis inside rejected relative link labels", () => {
    const result = cleanAiOutput("[**docs**](/path)", { mode: "html" });
    expect(result.text).toContain("<strong>docs</strong>");
    expect(result.text).not.toContain("&lt;strong&gt;");
  });

  it("html mode uses the outer URL for linked images", () => {
    const result = cleanAiOutput(
      "[![chart](https://img.example/a.png)](https://link.example)",
      { mode: "html" },
    );
    expect(result.text).toContain('href="https://link.example"');
    expect(result.text).toContain("chart");
    expect(result.text).not.toContain("img.example");
  });

  it("html mode preserves spaced and unspaced asterisks used as math", () => {
    expect(cleanAiOutput("2 * 3 * 4", { mode: "html" }).text).toContain("2 * 3 * 4");
    expect(cleanAiOutput("2*3*4", { mode: "html" }).text).toContain("2*3*4");
    expect(cleanAiOutput("2*3*4", { mode: "html" }).text).not.toContain("<em>");
    expect(cleanAiOutput("O(n**2)", { mode: "html" }).text).toContain("O(n**2)");
    expect(cleanAiOutput("O(n**2)", { mode: "html" }).text).not.toContain("<strong>");
  });

  it("html mode keeps list runs when mixed with headings", () => {
    const result = cleanAiOutput("- a\n- b\n# c", { mode: "html" });
    expect(result.text).toBe("<ul><li>a</li><li>b</li></ul><h1>c</h1>");
  });

  it("html mode does not emphasize inside code spans", () => {
    const result = cleanAiOutput("use `foo_bar` and `*x*`", { mode: "html" });
    expect(result.text).toContain("<code>foo_bar</code>");
    expect(result.text).toContain("<code>*x*</code>");
    expect(result.text).not.toContain("<code><em>");
  });

  it("does not parse links or emphasis inside inline code", () => {
    const plain = cleanAiOutput(
      "`[docs](https://example.com)` and `**literal**`",
      { mode: "plain" },
    );
    expect(plain.text).toBe("`[docs](https://example.com)` and `**literal**`");

    const html = cleanAiOutput(
      "`[docs](https://example.com)` and `**literal**`",
      { mode: "html" },
    );
    expect(html.text).toContain("<code>[docs](https://example.com)</code>");
    expect(html.text).toContain("<code>**literal**</code>");
    expect(html.text).not.toContain("<a ");
    expect(html.text).not.toContain("<strong>");
  });

  it("html mode renders strikethrough", () => {
    const result = cleanAiOutput("~~gone~~", { mode: "html" });
    expect(result.text).toContain("<del>gone</del>");
  });

  it("html mode does not promote list items into headings", () => {
    const result = cleanAiOutput("- # Title\n- ## Sub", { mode: "html" });
    expect(result.text).toBe("<ul><li># Title</li><li>## Sub</li></ul>");
  });

  it("html mode escapes raw HTML from the input", () => {
    const result = cleanAiOutput("Hello <script>alert(1)</script> **x**", {
      mode: "html",
    });
    expect(result.text).not.toContain("<script>");
    expect(result.text).toContain("&lt;script&gt;");
    expect(result.text).toContain("<strong>x</strong>");
  });

  it("html mode still strips invisibles before converting", () => {
    const result = cleanAiOutput("A\u200BB", { mode: "html" });
    expect(result.text).toContain("AB");
    expect(result.removedInvisibleCount).toBe(1);
  });

  it("leaves malformed link and image syntax unchanged", () => {
    const samples = [
      "![broken",
      "![alt](https://example.com",
      "[broken",
      "[label](https://example.com",
      "text [alone] text",
    ];
    for (const sample of samples) {
      expect(cleanAiOutput(sample, { mode: "plain" }).text).toContain(
        sample.includes("[alone]") ? "[alone]" : sample.slice(0, 6),
      );
    }
  });

  it("html mode preserves fenced code without turning underscores into emphasis", () => {
    const input = "Before\n\n```js\nconst get_user_name = 1\n```\n";
    const result = cleanAiOutput(input, { mode: "html" });
    expect(result.text).toContain("const get_user_name = 1");
    expect(result.text).not.toContain("<em>");
  });

  it("returns empty string for empty input", () => {
    expect(cleanAiOutput("", { mode: "plain" })).toEqual({
      text: "",
      removedInvisibleCount: 0,
    });
    expect(cleanAiOutput("", { mode: "html" }).text).toBe("");
  });

  it("treats whitespace-only input as empty output", () => {
    expect(cleanAiOutput("   \t  ", { mode: "html" }).text).toBe("");
    expect(cleanAiOutput("\n\n", { mode: "plain" }).text).toBe("");
  });

  it("html mode accepts titled and angle-bracket destinations", () => {
    const titled = cleanAiOutput('[docs](https://example.com "Docs")', {
      mode: "html",
    });
    expect(titled.text).toContain('href="https://example.com"');

    const angled = cleanAiOutput("[docs](<https://example.com>)", {
      mode: "html",
    });
    expect(angled.text).toContain('href="https://example.com"');
  });

  it("html mode does not inject code tags into hrefs", () => {
    const result = cleanAiOutput("[click](https://example.com/`x`)", {
      mode: "html",
    });
    expect(result.text).toContain('href="https://example.com/x"');
    expect(result.text).not.toContain("href=\"https://example.com/<code>");
  });
});
