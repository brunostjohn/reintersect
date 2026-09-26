import { describe, expect, it } from "@effect/vitest";
import { Either, Option, Schema } from "effect";
import {
  bookmarkHostname,
  normalizeBookmarkHref,
  TEAM_BOOKMARK_NAME_MAX_LENGTH,
  TeamBookmarkEmojiSchema,
  TeamBookmarkHrefSchema,
  TeamBookmarkKindSchema,
  TeamBookmarkNameSchema,
} from "./teamBookmark";

const decodeHref = Schema.decodeUnknownEither(TeamBookmarkHrefSchema);
const decodeName = Schema.decodeUnknownEither(TeamBookmarkNameSchema);
const decodeKind = Schema.decodeUnknownEither(TeamBookmarkKindSchema);
const decodeEmoji = Schema.decodeUnknownEither(TeamBookmarkEmojiSchema);

describe("TeamBookmarkHrefSchema", () => {
  it("accepts and trims absolute http and https addresses", () => {
    expect(decodeHref(" https://example.com/path?x=1 ")).toStrictEqual(
      Either.right("https://example.com/path?x=1"),
    );
    expect(decodeHref("http://example.com")).toStrictEqual(Either.right("http://example.com"));
  });

  it("rejects other schemes, bare hosts and addresses that do not parse", () => {
    expect(Either.isLeft(decodeHref("ftp://example.com"))).toBe(true);
    expect(Either.isLeft(decodeHref("example.com"))).toBe(true);
    expect(Either.isLeft(decodeHref("https://exa mple.com"))).toBe(true);
    expect(Either.isLeft(decodeHref("https://[::1"))).toBe(true);
  });
});

describe("normalizeBookmarkHref", () => {
  it("adds https to a bare host", () => {
    expect(normalizeBookmarkHref(" example.com ")).toBe("https://example.com");
  });

  it("keeps addresses that already name a scheme", () => {
    expect(normalizeBookmarkHref("http://x")).toBe("http://x");
    expect(normalizeBookmarkHref("mailto:team@example.com")).toBe("mailto:team@example.com");
  });
});

describe("bookmarkHostname", () => {
  it("reads the hostname of a valid address", () => {
    expect(bookmarkHostname("https://docs.example.com/a?b=1")).toStrictEqual(
      Option.some("docs.example.com"),
    );
  });

  it("returns none for an address that does not parse", () => {
    expect(bookmarkHostname("not a url")).toStrictEqual(Option.none());
  });
});

describe("TeamBookmarkNameSchema", () => {
  it("trims a single line name", () => {
    expect(decodeName("  Team docs ")).toStrictEqual(Either.right("Team docs"));
  });

  it("rejects empty, multi line and overlong names", () => {
    expect(Either.isLeft(decodeName("   "))).toBe(true);
    expect(Either.isLeft(decodeName("Team\ndocs"))).toBe(true);
    expect(Either.isLeft(decodeName("Team\r\ndocs"))).toBe(true);
    expect(Either.isLeft(decodeName("a".repeat(TEAM_BOOKMARK_NAME_MAX_LENGTH + 1)))).toBe(true);
  });
});

describe("TeamBookmarkKindSchema", () => {
  it("accepts links and folders only", () => {
    expect(decodeKind("link")).toStrictEqual(Either.right("link"));
    expect(decodeKind("folder")).toStrictEqual(Either.right("folder"));
    expect(Either.isLeft(decodeKind("section"))).toBe(true);
  });
});

describe("TeamBookmarkEmojiSchema", () => {
  it("accepts null or a non-empty key", () => {
    expect(decodeEmoji(null)).toStrictEqual(Either.right(null));
    expect(decodeEmoji("👺")).toStrictEqual(Either.right("👺"));
    expect(Either.isLeft(decodeEmoji(""))).toBe(true);
  });
});
