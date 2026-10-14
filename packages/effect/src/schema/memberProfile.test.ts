import { describe, expect, it } from "@effect/vitest";
import { Either, Option, Schema } from "effect";
import {
  detectProfileLinkKind,
  isLikelyEmail,
  isLikelyPhone,
  MEMBER_BIO_MAX,
  MEMBER_PROFILE_LINKS_MAX,
  MemberBannerAccentSchema,
  MemberBioSchema,
  normalizeBio,
  normalizeProfileLink,
  ProfileLinksSchema,
  phoneHref,
  profileLinkLabel,
} from "./memberProfile";

const decodes = <A, I>(schema: Schema.Schema<A, I>, value: unknown) =>
  Either.isRight(Schema.decodeUnknownEither(schema)(value));

describe("normalizeProfileLink", () => {
  it.each([
    ["github.com/brunostjohn", "https://github.com/brunostjohn"],
    ["  https://reintersect.com  ", "https://reintersect.com/"],
    ["http://example.org/about", "http://example.org/about"],
    ["www.linkedin.com/in/bruno", "https://www.linkedin.com/in/bruno"],
  ])("normalises %s to %s", (input, expected) => {
    expect(normalizeProfileLink(input)).toStrictEqual(Option.some(expected));
  });

  it.each([
    "",
    "   ",
    "javascript:alert(1)",
    "mailto:bruno@reintersect.com",
    "ftp://files.example.com",
    "localhost",
    "https://user:secret@example.com",
    `https://example.com/${"a".repeat(600)}`,
  ])("rejects %j", (input) => {
    expect(normalizeProfileLink(input)).toStrictEqual(Option.none());
  });
});

describe("detectProfileLinkKind", () => {
  it.each([
    ["https://github.com/brunostjohn", "github"],
    ["https://gist.github.com/brunostjohn/abc", "github"],
    ["https://www.linkedin.com/in/bruno-st-john", "linkedin"],
    ["https://uk.linkedin.com/in/bruno", "linkedin"],
    ["https://x.com/reintersect", "x"],
    ["https://twitter.com/reintersect", "x"],
    ["https://mobile.twitter.com/reintersect", "x"],
    ["https://reintersect.com", "website"],
    ["https://notgithub.com/bruno", "website"],
    ["https://github.com.evil.example/bruno", "website"],
    ["not a url", "website"],
  ] as const)("detects %s as %s", (link, kind) => {
    expect(detectProfileLinkKind(link)).toBe(kind);
  });
});

describe("profileLinkLabel", () => {
  it.each([
    ["https://github.com/brunostjohn", "brunostjohn"],
    ["https://github.com/reintersect/reintersect/pulls", "reintersect/reintersect"],
    ["https://github.com/", "github.com"],
    ["https://www.linkedin.com/in/bruno-st-john/", "bruno-st-john"],
    ["https://x.com/reintersect", "@reintersect"],
    ["https://www.reintersect.com/", "reintersect.com"],
    ["https://blog.example.org/posts/hello/?ref=card#top", "blog.example.org/posts/hello"],
  ])("labels %s as %s", (link, label) => {
    expect(profileLinkLabel(link)).toBe(label);
  });
});

describe("phone numbers", () => {
  it.each(["+353 87 123 4567", "(415) 555-0134", "020 7946 0018", "+1.415.555.0134"])(
    "accepts %s",
    (phone) => {
      expect(isLikelyPhone(phone)).toBe(true);
    },
  );

  it.each(["12345", "call me maybe", "+1 415 555 0134 ext 9", "1".repeat(16), "+".repeat(40)])(
    "rejects %s",
    (phone) => {
      expect(isLikelyPhone(phone)).toBe(false);
    },
  );

  it("builds a tel: href from the digits and a leading plus", () => {
    expect(phoneHref(" +353 (87) 123-4567 ")).toBe("tel:+353871234567");
    expect(phoneHref("(415) 555-0134")).toBe("tel:4155550134");
  });
});

describe("contact email", () => {
  it("accepts an address and rejects anything else", () => {
    expect(isLikelyEmail("bruno@reintersect.com")).toBe(true);
    expect(isLikelyEmail("bruno@reintersect")).toBe(false);
    expect(isLikelyEmail("bruno reintersect.com")).toBe(false);
    expect(isLikelyEmail(`${"a".repeat(250)}@x.io`)).toBe(false);
  });
});

describe("bio", () => {
  it("trims, keeps single blank lines and turns empty into null", () => {
    expect(normalizeBio("  Building Reintersect.\r\n\r\n\r\n\r\nSay hi.  ")).toBe(
      "Building Reintersect.\n\nSay hi.",
    );
    expect(normalizeBio(" \n \n ")).toBeNull();
  });

  it("caps a bio at the limit", () => {
    expect(decodes(MemberBioSchema, "a".repeat(MEMBER_BIO_MAX))).toBe(true);
    expect(decodes(MemberBioSchema, "a".repeat(MEMBER_BIO_MAX + 1))).toBe(false);
  });
});

describe("profile links", () => {
  it("allows up to the limit of web links", () => {
    const links = Array.from(
      { length: MEMBER_PROFILE_LINKS_MAX },
      (_, index) => `https://example.com/${index}`,
    );

    expect(decodes(ProfileLinksSchema, links)).toBe(true);
    expect(decodes(ProfileLinksSchema, [...links, "https://example.com/extra"])).toBe(false);
    expect(decodes(ProfileLinksSchema, ["javascript:alert(1)"])).toBe(false);
  });
});

describe("banner accent", () => {
  it("accepts a lowercase #rrggbb colour only", () => {
    expect(decodes(MemberBannerAccentSchema, "#773aed")).toBe(true);
    expect(decodes(MemberBannerAccentSchema, "#773AED")).toBe(false);
    expect(decodes(MemberBannerAccentSchema, "#7a3")).toBe(false);
    expect(decodes(MemberBannerAccentSchema, "violet")).toBe(false);
    expect(decodes(MemberBannerAccentSchema, "#773aed; background: url(x)")).toBe(false);
  });
});
