import { describe, expect, it } from "vitest";
import {
  domainChallenge,
  githubRefOf,
  isAllowedRedirectUri,
  isHttpsUrl,
  isValidAppSlug,
  isValidDomain,
  isValidEnvKey,
  isValidEnvValue,
  isValidGithubRepository,
  slugFromName,
} from "./appInputs";

describe("slugFromName", () => {
  it("lowercases, joins words with hyphens and drops accents", () => {
    expect(slugFromName("Acme Deploys")).toBe("acme-deploys");
    expect(slugFromName("  Café   Orders!! ")).toBe("cafe-orders");
  });

  it("keeps the slug within 32 characters without a trailing hyphen", () => {
    const slug = slugFromName("The release gate for every production deploy");

    expect(slug.length).toBeLessThanOrEqual(32);
    expect(slug.endsWith("-")).toBe(false);
  });
});

describe("isValidAppSlug", () => {
  it("accepts 3 to 32 lowercase letters, digits and inner hyphens", () => {
    expect(isValidAppSlug("acme-deploys")).toBe(true);
    expect(isValidAppSlug("ab")).toBe(false);
    expect(isValidAppSlug("-acme")).toBe(false);
    expect(isValidAppSlug("Acme")).toBe(false);
    expect(isValidAppSlug("xn--acme")).toBe(false);
  });
});

describe("isHttpsUrl", () => {
  it("accepts https URLs only", () => {
    expect(isHttpsUrl("https://acme.example.com/reintersect")).toBe(true);
    expect(isHttpsUrl("http://acme.example.com")).toBe(false);
    expect(isHttpsUrl("acme.example.com")).toBe(false);
  });
});

describe("isAllowedRedirectUri", () => {
  it("accepts https and loopback http without fragments or credentials", () => {
    expect(isAllowedRedirectUri("https://acme.example.com/callback")).toBe(true);
    expect(isAllowedRedirectUri("http://localhost:3000/callback")).toBe(true);
    expect(isAllowedRedirectUri("http://acme.example.com/callback")).toBe(false);
    expect(isAllowedRedirectUri("https://acme.example.com/callback#done")).toBe(false);
    expect(isAllowedRedirectUri("https://user:pass@acme.example.com/callback")).toBe(false);
  });
});

describe("domainChallenge", () => {
  it("names the TXT record under the domain and prefixes the token", () => {
    expect(domainChallenge({ domain: "acme.example.com", token: "tok_123" })).toEqual({
      name: "_reintersect-challenge.acme.example.com",
      value: "reintersect-app-verification=tok_123",
    });
  });
});

describe("environment variables", () => {
  it("accepts shell-style keys and non-empty values without NUL bytes", () => {
    expect(isValidEnvKey("LINEAR_API_KEY")).toBe(true);
    expect(isValidEnvKey("1PASSWORD")).toBe(false);
    expect(isValidEnvValue("tok_live")).toBe(true);
    expect(isValidEnvValue("")).toBe(false);
    expect(isValidEnvValue("a\0b")).toBe(false);
  });
});

describe("domains and GitHub trust", () => {
  it("validates lowercase domains and owner/name repositories", () => {
    expect(isValidDomain("acme.example.com")).toBe(true);
    expect(isValidDomain("Acme.example.com")).toBe(false);
    expect(isValidDomain("localhost")).toBe(false);
    expect(isValidGithubRepository("acme/deploys")).toBe(true);
    expect(isValidGithubRepository("acme")).toBe(false);
  });

  it("turns a branch name into a full ref", () => {
    expect(githubRefOf("main")).toBe("refs/heads/main");
    expect(githubRefOf("refs/tags/v1")).toBe("refs/tags/v1");
  });
});
