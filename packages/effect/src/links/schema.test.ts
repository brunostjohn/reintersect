import { describe, expect, it } from "@effect/vitest";
import { Option, Schema } from "effect";
import { LINK_URL_MAX_LENGTH, LinkUrlSchema, parseLinkUrl } from "#links/schema";

const isLinkUrl = Schema.is(LinkUrlSchema);

const longUrl = (length: number) =>
  `https://example.com/${"a".repeat(length - "https://example.com/".length)}`;

describe("LinkUrlSchema", () => {
  it.each([
    "https://example.com",
    "http://example.com/path?query=1#hash",
    "https://sub.example.co.uk:8443/a/b",
    longUrl(LINK_URL_MAX_LENGTH),
  ])("accepts %s", (value) => {
    expect(isLinkUrl(value)).toBe(true);
  });

  it.each([
    "ftp://example.com",
    "javascript:alert(1)",
    "mailto:someone@example.com",
    "data:text/html,hi",
    "https://user@example.com",
    "https://user:secret@example.com",
    "example.com",
    "",
    longUrl(LINK_URL_MAX_LENGTH + 1),
  ])("rejects %s", (value) => {
    expect(isLinkUrl(value)).toBe(false);
  });
});

describe("parseLinkUrl", () => {
  it("returns the parsed URL for an acceptable address", () => {
    const parsed = parseLinkUrl("https://example.com/a?b=1");

    expect(Option.map(parsed, (url) => url.hostname)).toStrictEqual(Option.some("example.com"));
  });

  it.each(["ftp://example.com", "https://user:secret@example.com", "not a url"])(
    "returns none for %s without throwing",
    (value) => {
      expect(parseLinkUrl(value)).toStrictEqual(Option.none());
    },
  );
});
