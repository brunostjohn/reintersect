import { describe, expect, it } from "vitest";
import { htmlToPlainText } from "./plainText";

describe("htmlToPlainText", () => {
  it("strips tags", () => {
    expect(htmlToPlainText("<h1><strong>Hello</strong> world</h1>")).toBe("Hello world");
  });

  it("decodes HTML entities left behind by tag stripping", () => {
    expect(htmlToPlainText("<p>Test assumptions &amp; demonstrate velocity</p>")).toBe(
      "Test assumptions & demonstrate velocity",
    );
    expect(htmlToPlainText("&lt;not a tag&gt; &quot;quoted&quot;")).toBe('<not a tag> "quoted"');
  });

  it("normalizes non-breaking spaces to regular spaces", () => {
    expect(htmlToPlainText("a&nbsp;b")).toBe("a b");
    expect(htmlToPlainText("a\u00A0b")).toBe("a b");
  });

  it("preserves a user-typed literal &nbsp;", () => {
    // The browser serializes the typed text "&nbsp;" as "&amp;nbsp;".
    expect(htmlToPlainText("a &amp;nbsp; b")).toBe("a &nbsp; b");
  });

  it("does not double-decode escaped entity text", () => {
    // The typed text "&amp;" serializes as "&amp;amp;" and must decode back to "&amp;".
    expect(htmlToPlainText("&amp;amp;")).toBe("&amp;");
    expect(htmlToPlainText("&amp;lt;")).toBe("&lt;");
  });
});
