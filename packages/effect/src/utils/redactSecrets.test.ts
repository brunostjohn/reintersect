import { describe, expect, it } from "vitest";
import { redactSecrets, trailingSecretPrefixLength } from "./redactSecrets";

describe("redactSecrets", () => {
  it("redacts common command and output credential forms", () => {
    const text = [
      "Authorization: Bearer secret-token",
      "API_KEY=very-secret",
      '{"refresh_token":"json-secret"}',
      "https://user:password@example.com/repository.git",
      "github_pat_1234567890abcdefghijklmnopqrstuvwxyz",
      "-----BEGIN PRIVATE KEY-----\nprivate-material\n-----END PRIVATE KEY-----",
    ].join("\n");

    const result = redactSecrets(text);

    expect(result).not.toContain("secret-token");
    expect(result).not.toContain("very-secret");
    expect(result).not.toContain("json-secret");
    expect(result).not.toContain("password");
    expect(result).not.toContain("github_pat_");
    expect(result).not.toContain("private-material");
    expect(result).toContain('"refresh_token":"[Redacted]"');
    expect(result.split("\n")).toHaveLength(text.split("\n").length);
  });

  it("redacts exact runtime values even when their keys do not look sensitive", () => {
    const result = redactSecrets("DATABASE_URL=postgres://example\nFEATURE_FLAG=enabled\nshort=x", [
      "postgres://example",
      "enabled",
      "x",
    ]);

    expect(result).toBe("DATABASE_URL=[Redacted]\nFEATURE_FLAG=[Redacted]\nshort=x");
  });

  it("keeps a shell reference standing in for a secret", () => {
    const text = [
      'infisical login --client-secret="$INFISICAL_CLIENT_SECRET"',
      'token="$(cat f)"',
    ].join("\n");

    expect(redactSecrets(text)).toBe(text);
  });

  it("redacts longer overlapping values first", () => {
    expect(redactSecrets("prefix-token token", ["token", "prefix-token"])).toBe(
      "[Redacted] [Redacted]",
    );
  });
});

describe("trailingSecretPrefixLength", () => {
  it("measures the longest trailing piece that could start a sensitive value", () => {
    expect(trailingSecretPrefixLength("output sk-live", ["sk-live-secret", "sk-l"])).toBe(7);
    expect(trailingSecretPrefixLength("output s", ["sk-live-secret"])).toBe(1);
  });

  it("holds nothing back once the value is complete or cannot continue", () => {
    expect(trailingSecretPrefixLength("sk-live-secret", ["sk-live-secret"])).toBe(0);
    expect(trailingSecretPrefixLength("output done", ["sk-live-secret"])).toBe(0);
  });

  it("ignores values too short for exact redaction", () => {
    expect(trailingSecretPrefixLength("output ab", ["abc"])).toBe(0);
  });
});
