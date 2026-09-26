import { describe, expect, it } from "@effect/vitest";
import { linkHostname, normalizeLinkUrl } from "#links/normalize";

describe("normalizeLinkUrl", () => {
  it.each([
    ["HTTPS://EXAMPLE.COM/Path", "https://example.com/Path"],
    ["https://example.com:443/a", "https://example.com/a"],
    ["http://example.com:80/a", "http://example.com/a"],
    ["https://example.com:8443/a", "https://example.com:8443/a"],
    ["https://example.com/a#section", "https://example.com/a"],
    ["https://example.com", "https://example.com/"],
    ["https://example.com/a/", "https://example.com/a/"],
    ["https://example.com/A%20B", "https://example.com/A%20B"],
  ])("normalizes %s", (input, expected) => {
    expect(normalizeLinkUrl(input)).toBe(expected);
  });

  it.each([
    "utm_source",
    "utm_medium",
    "utm_campaign",
    "fbclid",
    "gclid",
    "gbraid",
    "wbraid",
    "msclkid",
    "dclid",
    "twclid",
    "igshid",
    "ref_src",
    "mc_cid",
    "mc_eid",
  ])("drops the %s parameter", (name) => {
    expect(normalizeLinkUrl(`https://example.com/a?${name}=x`)).toBe("https://example.com/a");
  });

  it("keeps every other parameter in its original order", () => {
    expect(normalizeLinkUrl("https://example.com/a?z=1&utm_source=x&b=2&gclid=y&a=3")).toBe(
      "https://example.com/a?z=1&b=2&a=3",
    );
  });

  it("returns an unusable address unchanged", () => {
    expect(normalizeLinkUrl("ftp://example.com")).toBe("ftp://example.com");
  });

  it.each([
    "HTTPS://EXAMPLE.COM:443/Path?utm_source=x&b=2#frag",
    "http://example.com:80",
    "https://example.com/a?q=hello%20world",
    "https://example.com/a?q=a+b",
  ])("is idempotent for %s", (input) => {
    const once = normalizeLinkUrl(input);

    expect(normalizeLinkUrl(once)).toBe(once);
  });
});

describe("linkHostname", () => {
  it.each([
    ["https://www.example.com/a", "example.com"],
    ["https://EXAMPLE.com/a", "example.com"],
    ["https://wwwx.example.com/a", "wwwx.example.com"],
    ["https://sub.www.example.com", "sub.www.example.com"],
    ["not a url", ""],
  ])("reads the hostname of %s", (input, expected) => {
    expect(linkHostname(input)).toBe(expected);
  });
});
