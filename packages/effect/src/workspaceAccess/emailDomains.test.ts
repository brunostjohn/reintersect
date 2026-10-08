import { describe, expect, it } from "@effect/vitest";
import { Option } from "effect";
import {
  isPublicEmailDomain,
  normalizeEmailDomain,
  PUBLIC_EMAIL_DOMAINS,
  usesPublicEmailDomain,
} from "#workspaceAccess/emailDomains";

describe("normalizeEmailDomain", () => {
  it("takes the domain from an email address", () => {
    expect(normalizeEmailDomain("ada@acme.com")).toStrictEqual(Option.some("acme.com"));
  });

  it("accepts a bare domain", () => {
    expect(normalizeEmailDomain("acme.com")).toStrictEqual(Option.some("acme.com"));
  });

  it("strips a leading at sign", () => {
    expect(normalizeEmailDomain("@acme.com")).toStrictEqual(Option.some("acme.com"));
  });

  it("lowercases and trims surrounding whitespace", () => {
    expect(normalizeEmailDomain("  Ada@ACME.Com  ")).toStrictEqual(Option.some("acme.com"));
  });

  it("keeps a subdomain unchanged", () => {
    expect(normalizeEmailDomain("eng.acme.com")).toStrictEqual(Option.some("eng.acme.com"));
  });

  it("rejects a domain without a dot", () => {
    expect(normalizeEmailDomain("localhost")).toStrictEqual(Option.none());
  });

  it("rejects an empty string", () => {
    expect(normalizeEmailDomain("")).toStrictEqual(Option.none());
    expect(normalizeEmailDomain("   ")).toStrictEqual(Option.none());
  });

  it("rejects embedded whitespace", () => {
    expect(normalizeEmailDomain("acme corp.com")).toStrictEqual(Option.none());
    expect(normalizeEmailDomain("ada@acme\tcorp.com")).toStrictEqual(Option.none());
  });

  it("rejects url shaped input", () => {
    expect(normalizeEmailDomain("https://acme.com")).toStrictEqual(Option.none());
    expect(normalizeEmailDomain("acme.com/signup")).toStrictEqual(Option.none());
  });

  it("rejects a domain that starts or ends with a dot or dash", () => {
    expect(normalizeEmailDomain(".acme.com")).toStrictEqual(Option.none());
    expect(normalizeEmailDomain("acme.com.")).toStrictEqual(Option.none());
    expect(normalizeEmailDomain("-acme.com")).toStrictEqual(Option.none());
    expect(normalizeEmailDomain("acme.com-")).toStrictEqual(Option.none());
  });

  it("rejects a domain longer than 253 characters", () => {
    const long = `${"a".repeat(250)}.com`;

    expect(long.length).toBe(254);
    expect(normalizeEmailDomain(long)).toStrictEqual(Option.none());
    expect(normalizeEmailDomain(`${"a".repeat(249)}.com`)).toStrictEqual(
      Option.some(`${"a".repeat(249)}.com`),
    );
  });
});

describe("isPublicEmailDomain", () => {
  it("recognizes a public mailbox provider", () => {
    expect(isPublicEmailDomain("gmail.com")).toBe(true);
    expect(isPublicEmailDomain("icloud.com")).toBe(true);
    expect(isPublicEmailDomain("outlook.com")).toBe(true);
    expect(isPublicEmailDomain("mail.ru")).toBe(true);
    expect(isPublicEmailDomain("web.de")).toBe(true);
    expect(isPublicEmailDomain("proton.me")).toBe(true);
    expect(isPublicEmailDomain("163.com")).toBe(true);
  });

  it("does not claim a company domain is public", () => {
    expect(isPublicEmailDomain("acme.com")).toBe(false);
    expect(isPublicEmailDomain("eng.acme.com")).toBe(false);
    expect(isPublicEmailDomain("mail.acme.com")).toBe(false);
  });

  it("covers every listed provider", () => {
    for (const domain of PUBLIC_EMAIL_DOMAINS) {
      expect(isPublicEmailDomain(domain)).toBe(true);
    }
  });
});

describe("usesPublicEmailDomain", () => {
  it("classifies normalized email addresses with the provider dataset", () => {
    expect(usesPublicEmailDomain(" Ada@GMAIL.com ")).toBe(true);
    expect(usesPublicEmailDomain("ada@acme.com")).toBe(false);
    expect(usesPublicEmailDomain("ada@acme.test")).toBe(false);
  });
});
