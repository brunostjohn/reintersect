import { HttpApiSchema } from "@effect/platform";
import { Either, Equal, Option } from "effect";
import { describe, expect, it } from "vitest";
import { makeReintersectApiErrorPath } from "#errors/common";
import { ReintersectAppPatternInvalidError } from "./deployErrors";
import { compileReferencePattern } from "./patterns";
import { fallbackPublicSuffixList } from "./publicSuffix";

const options = { publicSuffixes: fallbackPublicSuffixList };

const compile = (pattern: string) => compileReferencePattern(pattern, options);

const failure = (pattern: string) =>
  Either.match(compile(pattern), {
    onLeft: (error) => ({ reason: error.reason, message: error.message }),
    onRight: () => null,
  });

describe("reference pattern grammar", () => {
  it("compiles literal hosts with params, optional finals and trailing wildcards", () => {
    expect(Either.getOrThrow(compile("https://vercel.com/:team/:project/:deploymentId"))).toEqual({
      source: "https://vercel.com/:team/:project/:deploymentId",
      host: { kind: "exact", name: "vercel.com" },
      segments: [
        { kind: "param", name: "team" },
        { kind: "param", name: "project" },
        { kind: "param", name: "deploymentId" },
      ],
      tail: { kind: "none" },
      trailingSlash: false,
    });
    expect(
      Either.getOrThrow(compile("https://linear.app/:workspace/issue/:id/:slug?")).tail,
    ).toEqual({ kind: "optionalParam", name: "slug" });
    expect(Either.getOrThrow(compile("https://*.example.com/docs/*"))).toMatchObject({
      host: { kind: "subdomains", suffix: "example.com" },
      segments: [{ kind: "literal", value: "docs" }],
      tail: { kind: "wildcard" },
    });
  });

  it("accepts registrable wildcard hosts, optional subdomains and a final optional slash", () => {
    expect(Either.getOrThrow(compile("https://*.acme.vercel.app/:id")).host).toEqual({
      kind: "subdomains",
      suffix: "acme.vercel.app",
    });
    expect(Either.getOrThrow(compile("https://{*.}?sentry.io/issues/:id{/}?"))).toMatchObject({
      host: { kind: "optionalSubdomains", suffix: "sentry.io" },
      trailingSlash: true,
    });
    expect(Either.getOrThrow(compile("https://Example.COM")).host).toEqual({
      kind: "exact",
      name: "example.com",
    });
    expect(Either.getOrThrow(compile("https://example.com")).segments).toEqual([
      { kind: "literal", value: "" },
    ]);
  });

  it("rejects wildcards that span a public suffix", () => {
    expect(failure("https://*.com/:id")).toEqual({
      reason: "public-suffix-wildcard",
      message:
        'Wildcard "*.com" spans a public suffix: use a registrable domain such as "*.example.com"',
    });
    expect(failure("https://*.vercel.app/:id")).toEqual({
      reason: "public-suffix-wildcard",
      message:
        'Wildcard "*.vercel.app" spans a public suffix: use a registrable domain such as "*.example.vercel.app"',
    });
    expect(failure("https://{*.}?co.uk/:id")?.reason).toBe("public-suffix-wildcard");
    expect(
      Either.isRight(
        compileReferencePattern("https://*.vercel.app/:id", {
          publicSuffixes: { isPublicSuffix: () => false },
        }),
      ),
    ).toBe(true);
  });

  it("rejects the URLPattern constructs outside the grammar with plain-English reasons", () => {
    expect(failure("https://github.com/:owner/:repo/pull/:number(\\d+)")).toEqual({
      reason: "regex-group",
      message:
        'Custom regex groups are not supported in ":number(\\d+)": use a plain :param and validate it in resolve',
    });
    expect(failure("https://example.com/*/edit")).toEqual({
      reason: "wildcard-not-final",
      message: '"*" is only allowed as the final path segment',
    });
    expect(failure("https://example.com/search?q=:query")).toEqual({
      reason: "search-or-hash",
      message:
        "Search patterns (?...) are not supported: references match scheme, host and path only",
    });
    expect(failure("https://example.com/docs#:anchor")).toEqual({
      reason: "search-or-hash",
      message:
        "Hash patterns (#...) are not supported: references match scheme, host and path only",
    });
    expect(failure("https://example.com/:a-:b")).toEqual({
      reason: "multiple-params",
      message: 'Segment ":a-:b" has more than one :param: each path segment may hold at most one',
    });
    expect(failure("http://example.com/:id")).toEqual({
      reason: "insecure-scheme",
      message: 'Reference patterns must use https:// (found "http://")',
    });
    expect(failure("https://example.com/:org?/settings")).toEqual({
      reason: "optional-not-final",
      message: 'Only the final path segment may be optional (":org?")',
    });
  });

  it("rejects malformed hosts, segments and modifiers", () => {
    expect(failure("example.com/:id")?.reason).toBe("not-absolute");
    expect(failure("https://user:pass@example.com/:id")?.reason).toBe("credentials");
    expect(failure("https://example.com:8443/:id")).toEqual({
      reason: "host-port",
      message:
        'Host "example.com:8443" has a port or :param; hosts must be literal or a leading "*." wildcard',
    });
    expect(failure("https://example.com?q=1")?.reason).toBe("search-or-hash");
    expect(failure("https://*.*.example.com/:id")?.reason).toBe("host-wildcard");
    expect(failure("https://api.*.example.com/:id")?.reason).toBe("host-wildcard");
    expect(failure("https://192.168.0.1/:id")?.reason).toBe("host-invalid");
    expect(failure("https://localhost/:id")?.reason).toBe("host-invalid");
    expect(failure("https://example.com/:id+")?.reason).toBe("param-name");
    expect(failure("https://example.com/:id*")?.reason).toBe("param-wildcard");
    expect(failure("https://example.com/v:id")?.reason).toBe("param-partial");
    expect(failure("https://example.com/files*")?.reason).toBe("wildcard-partial");
    expect(failure("https://example.com/{a,b}")?.reason).toBe("unsupported-group");
    expect(failure("https://example.com/docs/*{/}?")?.reason).toBe("unsupported-group");
    expect(failure("https://example.com/a+b")?.reason).toBe("literal-invalid");
    expect(failure("https://example.com/a//b")?.reason).toBe("empty-segment");
    expect(failure("https://example.com/:id/x/:id")?.reason).toBe("duplicate-param");
    expect(failure("https://example.com/:rest/*")?.reason).toBe("duplicate-param");
  });

  it("enforces segment, group and length caps", () => {
    const segments = Array.from({ length: 17 }, (_, index) => `s${index}`).join("/");
    const groups = Array.from({ length: 8 }, (_, index) => `:p${index}`).join("/");

    expect(failure(`https://example.com/${segments}`)?.reason).toBe("too-many-segments");
    expect(Either.isRight(compile(`https://example.com/${groups}`))).toBe(true);
    expect(failure(`https://*.example.com/${groups}`)?.reason).toBe("too-many-groups");
    expect(failure(`https://example.com/${"a".repeat(2100)}`)?.reason).toBe("too-long");
  });

  it("carries the pattern and manifest path on the typed error", () => {
    const error = Option.getOrThrow(
      Either.getLeft(
        compileReferencePattern("https://*.com/:id", {
          ...options,
          path: ["references", 0, "patterns", 1, "pattern"],
        }),
      ),
    );

    expect(error._tag).toBe("ReintersectAppPatternInvalidError");
    expect(error.pattern).toBe("https://*.com/:id");
    expect(
      Equal.equals(
        error.path,
        makeReintersectApiErrorPath(["references", 0, "patterns", 1, "pattern"]),
      ),
    ).toBe(true);
    expect(HttpApiSchema.getStatusError(ReintersectAppPatternInvalidError)).toBe(422);
  });
});
