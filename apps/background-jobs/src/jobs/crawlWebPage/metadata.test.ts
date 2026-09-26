import { describe, expect, it } from "@effect/vitest";
import {
  LinkBlockedError,
  LinkInvalidUrlError,
  LinkNotHtmlError,
  LinkTimeoutError,
  LinkTooLargeError,
  LinkUnreachableError,
  LinkUpstreamStatusError,
} from "@reintersect/effect/errors";
import {
  CONNECTOR_RESOURCE_DETAILS_VERSION,
  ConnectorResourceWebDetailsSchema,
} from "@reintersect/effect/schema";
import { Schema } from "effect";
import { boundedText, crawlFailureOf, crawlMetaOf, pdfTitleOf } from "./metadata";
import { WebPageUnsupportedError } from "./types";

const HOST = "example.com";

describe("crawlMetaOf", () => {
  it("bounds every text field so the stored details always decode", () => {
    const meta = crawlMetaOf({
      title: `  ${"t".repeat(900)}  `,
      description: "d".repeat(3000),
      siteName: "s".repeat(700),
      ogType: "o".repeat(200),
      author: "a".repeat(400),
      lang: "l".repeat(100),
      contentType: `text/html; ${"c".repeat(400)}`,
      canonicalUrl: `https://example.com/${"x".repeat(3000)}`,
      finalUrl: "https://example.com/a",
      publishedAt: "2026-09-20T10:00:00.000Z",
      modifiedAt: "not a date",
    });

    expect(meta.title).toHaveLength(512);
    expect(meta.description).toHaveLength(1024);
    expect(meta.siteName).toHaveLength(512);
    expect(meta.ogType).toHaveLength(64);
    expect(meta.author).toHaveLength(256);
    expect(meta.lang).toHaveLength(64);
    expect(meta.contentType).toHaveLength(256);
    expect(meta.canonicalUrl).toBeNull();
    expect(meta.finalUrl).toBe("https://example.com/a");
    expect(meta.publishedAt).toEqual(new Date("2026-09-20T10:00:00.000Z"));
    expect(meta.modifiedAt).toBeNull();

    const decoded = Schema.decodeUnknownEither(ConnectorResourceWebDetailsSchema)({
      _tag: "web",
      version: CONNECTOR_RESOURCE_DETAILS_VERSION,
      webPageId: "page",
      host: HOST,
      crawlStatus: "ready",
      siteName: meta.siteName,
      ogType: meta.ogType,
      lang: meta.lang,
      contentType: meta.contentType,
      canonicalUrl: meta.canonicalUrl,
      finalUrl: meta.finalUrl,
    });

    expect(decoded._tag).toBe("Right");
  });

  it("turns blank text into null", () => {
    expect(boundedText("   ", 10)).toBeNull();
    expect(boundedText(undefined, 10)).toBeNull();
    expect(boundedText(" Hello ", 10)).toBe("Hello");
  });
});

describe("pdfTitleOf", () => {
  it("names a PDF after the last path segment", () => {
    expect(pdfTitleOf("https://example.com/files/Annual%20report.pdf")).toBe("Annual report.pdf");
    expect(pdfTitleOf("https://example.com/files/%E0%A4%A.pdf")).toBe("%E0%A4%A.pdf");
  });
});

describe("crawlFailureOf", () => {
  it("maps each fetch failure to its stored category", () => {
    const message = "failed";

    expect(crawlFailureOf(new LinkBlockedError({ host: HOST, message }))).toEqual({
      failure: "blocked",
    });
    expect(crawlFailureOf(new LinkInvalidUrlError({ message }))).toEqual({ failure: "invalid" });
    expect(crawlFailureOf(new LinkTimeoutError({ host: HOST, message }))).toEqual({
      failure: "timeout",
    });
    expect(crawlFailureOf(new LinkUnreachableError({ host: HOST, message }))).toEqual({
      failure: "unreachable",
    });
    expect(crawlFailureOf(new LinkTooLargeError({ host: HOST, limitBytes: 1, message }))).toEqual({
      failure: "too_large",
    });
    expect(
      crawlFailureOf(new LinkNotHtmlError({ host: HOST, contentType: "image/png", message })),
    ).toEqual({ failure: "unsupported" });
    expect(crawlFailureOf(new WebPageUnsupportedError({ message }))).toEqual({
      failure: "unsupported",
    });
    expect(
      crawlFailureOf(new LinkUpstreamStatusError({ host: HOST, status: 410, message })),
    ).toEqual({ failure: "not_found", upstreamStatus: 410 });
    expect(
      crawlFailureOf(new LinkUpstreamStatusError({ host: HOST, status: 500, message })),
    ).toEqual({ failure: "upstream_status", upstreamStatus: 500 });
  });
});
