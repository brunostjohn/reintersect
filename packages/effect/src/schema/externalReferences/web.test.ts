import { Schema } from "effect";
import { describe, expect, it } from "vitest";
import { EXTERNAL_REFERENCE_PROVIDERS, parseExternalReferenceUrl } from "./index";
import { parseWebReferenceUrl, WebReferenceDetails, WebReferenceTarget } from "./web";

const isTarget = Schema.is(WebReferenceTarget);

const readyDetails = {
  provider: "web",
  kind: "page",
  identifier: "https://example.com/a",
  url: "https://example.com/a",
  title: "Example",
  description: null,
  webPageId: "page_1",
  host: "example.com",
  siteName: "Example",
  ogType: "article",
  publishedAt: "2026-09-01T00:00:00.000Z",
  author: null,
  lang: "en",
  contentType: "text/html",
  canonicalUrl: "https://example.com/a",
  finalUrl: "https://example.com/a",
  image: { key: "web/images/page_1/abc", width: 1200, height: 630 },
  favicon: { id: "fav_1", key: "web/favicons/fav_1/abc" },
  crawlStatus: "ready",
  failure: null,
  fetchedAt: "2026-09-01T00:00:00.000Z",
} as const;

describe("parseWebReferenceUrl", () => {
  it("keys a page by its normalized url and keeps the address as given", () => {
    expect(
      parseWebReferenceUrl("https://WWW.Example.com:443/a?utm_source=x&b=2&gclid=y#part"),
    ).toStrictEqual({
      provider: "web",
      kind: "page",
      identifier: "https://www.example.com/a?b=2",
      url: "https://WWW.Example.com:443/a?utm_source=x&b=2&gclid=y#part",
    });
  });

  it.each([
    "ftp://example.com/a",
    "mailto:someone@example.com",
    "javascript:alert(1)",
    "https://user:secret@example.com/a",
    "https://example.com/a b",
    " https://example.com/a",
    "https://example.com\\a",
    "not a url",
    `https://example.com/${"a".repeat(2048)}`,
  ])("rejects %s", (value) => {
    expect(parseWebReferenceUrl(value)).toBeUndefined();
  });

  it("stays out of the provider list that upgrades pasted links", () => {
    expect(EXTERNAL_REFERENCE_PROVIDERS.map(({ name }) => name)).toStrictEqual([
      "linear",
      "github",
      "granola",
    ]);
    expect(parseExternalReferenceUrl("https://example.com/a")).toBeUndefined();
  });
});

describe("WebReferenceTarget", () => {
  it("accepts a parsed target", () => {
    expect(isTarget(parseWebReferenceUrl("https://example.com/a?fbclid=1"))).toBe(true);
  });

  it("rejects an identifier that is not the normalized url", () => {
    expect(
      isTarget({
        provider: "web",
        kind: "page",
        identifier: "https://example.com/b",
        url: "https://example.com/a",
      }),
    ).toBe(false);
  });

  it("rejects a url that is not http or https", () => {
    expect(
      isTarget({
        provider: "web",
        kind: "page",
        identifier: "ftp://example.com/a",
        url: "ftp://example.com/a",
      }),
    ).toBe(false);
  });
});

describe("WebReferenceDetails", () => {
  const isDetails = Schema.is(WebReferenceDetails);

  it("accepts ready and pending pages", () => {
    expect(isDetails(readyDetails)).toBe(true);
    expect(
      isDetails({
        ...readyDetails,
        image: null,
        favicon: null,
        crawlStatus: "pending",
        fetchedAt: null,
      }),
    ).toBe(true);
  });

  it("accepts a known failure and rejects an unknown one", () => {
    expect(isDetails({ ...readyDetails, crawlStatus: "failed", failure: "blocked" })).toBe(true);
    expect(isDetails({ ...readyDetails, crawlStatus: "failed", failure: "teapot" })).toBe(false);
  });
});
