import { describe, expect, it } from "vitest";
import { inertHtml } from "./inertHtml.ts";

describe("inertHtml", () => {
  it("turns link marks into styled text, however deeply they nest", () => {
    const html = inertHtml(
      '<em><strong><a href="https://example.com/a" target="_blank" rel="noopener">Fix</a></strong></em> now',
    );

    expect(html).not.toMatch(/<a\b/u);
    expect(html).not.toContain("</a>");
    expect(html).toContain("<em><strong><span");
    expect(html).toContain("data-inert-link>Fix</span></strong></em> now");
  });

  it("leaves escaped text that only looks like a tag alone", () => {
    expect(inertHtml("&lt;a href=&quot;x&quot;&gt;")).toBe("&lt;a href=&quot;x&quot;&gt;");
  });
});
