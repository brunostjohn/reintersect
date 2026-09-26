import { Option } from "effect";
import { describe, expect, it } from "vitest";
import { bookmarkWebRef, bookmarkWebRefs, faviconsByRef } from "./bookmarkFavicons";

const FAVICON = { id: "favicon-1", key: "web/favicons/favicon-1/abc" };

const webDetails = (favicon: typeof FAVICON | null) => ({
  _tag: "web",
  version: 1,
  webPageId: "page-1",
  host: "example.com",
  crawlStatus: "ready",
  favicon,
});

describe("bookmarkWebRef", () => {
  it("keys a web link by its normalized url", () => {
    expect(bookmarkWebRef("https://Example.com/docs#intro")).toEqual(
      Option.some("web:https://example.com/docs"),
    );
  });

  it("skips links that never bind a web record", () => {
    expect(Option.isNone(bookmarkWebRef("mailto:someone@example.com"))).toBe(true);
    expect(Option.isNone(bookmarkWebRef("https://example.com/logo.png"))).toBe(true);
  });
});

describe("bookmarkWebRefs", () => {
  it("drops folders and duplicates", () => {
    expect(
      bookmarkWebRefs([null, "https://example.com/docs", "https://example.com/docs#top"]),
    ).toEqual(["web:https://example.com/docs"]);
  });
});

describe("faviconsByRef", () => {
  it("maps stored favicons by ref and skips rows without one", () => {
    const favicons = faviconsByRef([
      { externalRef: "web:https://example.com/", details: webDetails(FAVICON) },
      { externalRef: "web:https://empty.example/", details: webDetails(null) },
      { externalRef: "web:https://broken.example/", details: { _tag: "linear" } },
    ]);

    expect(favicons.get("web:https://example.com/")).toEqual(FAVICON);
    expect(favicons.has("web:https://empty.example/")).toBe(false);
    expect(favicons.has("web:https://broken.example/")).toBe(false);
  });
});
