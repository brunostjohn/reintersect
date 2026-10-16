import { Array, Either, Option } from "effect";
import { describe, expect, it } from "vitest";
import { compareReferencePatternSpecificity, matchReferencePattern } from "./patternMatch";
import { compileReferencePattern } from "./patterns";
import { fallbackPublicSuffixList } from "./publicSuffix";

const compiled = (pattern: string) =>
  Either.getOrThrow(compileReferencePattern(pattern, { publicSuffixes: fallbackPublicSuffixList }));

const match = (pattern: string, url: string) =>
  Option.getOrNull(matchReferencePattern(compiled(pattern), url));

describe("reference pattern matcher", () => {
  it("captures whole-segment params and ignores search and hash", () => {
    expect(
      match(
        "https://vercel.com/:team/:project/:deploymentId",
        "https://vercel.com/acme/web/dpl_123?tab=logs#top",
      ),
    ).toEqual({ team: "acme", project: "web", deploymentId: "dpl_123" });
    expect(match("https://vercel.com/:team/:project", "https://vercel.com/acme/web/extra")).toBe(
      null,
    );
    expect(match("https://vercel.com/:team/:project", "https://vercel.com/acme")).toBe(null);
    expect(match("https://vercel.com/:team/:project", "https://vercel.com/acme/")).toBe(null);
  });

  it("matches optional final params, optional trailing slashes and trailing wildcards", () => {
    const issue = "https://linear.app/:workspace/issue/:id/:slug?";

    expect(match(issue, "https://linear.app/acme/issue/ENG-1")).toEqual({
      workspace: "acme",
      id: "ENG-1",
    });
    expect(match(issue, "https://linear.app/acme/issue/ENG-1/fix-login")).toEqual({
      workspace: "acme",
      id: "ENG-1",
      slug: "fix-login",
    });
    expect(match(issue, "https://linear.app/acme/issue/ENG-1/")).toBe(null);
    expect(match(`${issue}{/}?`, "https://linear.app/acme/issue/ENG-1/")).toEqual({
      workspace: "acme",
      id: "ENG-1",
    });
    expect(match(`${issue}{/}?`, "https://linear.app/acme/issue/ENG-1/fix/")).toEqual({
      workspace: "acme",
      id: "ENG-1",
      slug: "fix",
    });
    expect(match("https://example.com/docs/*", "https://example.com/docs/a/b")).toEqual({
      rest: "a/b",
    });
    expect(match("https://example.com/docs/*", "https://example.com/docs/")).toEqual({ rest: "" });
    expect(match("https://example.com/docs/*", "https://example.com/docs")).toBe(null);
    expect(match("https://example.com", "https://example.com")).toEqual({});
    expect(match("https://example.com/", "https://example.com/a")).toBe(null);
  });

  it("matches wildcard hosts with and without the apex", () => {
    expect(match("https://*.example.com/:id", "https://eu.example.com/1")).toEqual({ id: "1" });
    expect(match("https://*.example.com/:id", "https://a.b.example.com/1")).toEqual({ id: "1" });
    expect(match("https://*.example.com/:id", "https://example.com/1")).toBe(null);
    expect(match("https://*.example.com/:id", "https://badexample.com/1")).toBe(null);
    expect(match("https://{*.}?sentry.io/:id", "https://sentry.io/1")).toEqual({ id: "1" });
    expect(match("https://{*.}?sentry.io/:id", "https://acme.sentry.io/1")).toEqual({ id: "1" });
    expect(match("https://example.com/:id", "https://EXAMPLE.com/1")).toEqual({ id: "1" });
  });

  it("rejects other schemes, ports, credentials and unparsable input", () => {
    const pattern = "https://example.com/:id";

    expect(match(pattern, "http://example.com/1")).toBe(null);
    expect(match(pattern, "https://example.com:8443/1")).toBe(null);
    expect(match(pattern, "https://example.com:443/1")).toEqual({ id: "1" });
    expect(match(pattern, "https://user:pass@example.com/1")).toBe(null);
    expect(match(pattern, "not a url")).toBe(null);
  });

  it("keeps params percent-encoded and compares literals case-sensitively", () => {
    expect(match("https://example.com/f/:name", "https://example.com/f/a%20b")).toEqual({
      name: "a%20b",
    });
    expect(match("https://example.com/Docs/:id", "https://example.com/docs/1")).toBe(null);
  });

  it("stays linear on ReDoS-shaped input", () => {
    const hostile = `https://example.com/${"a/".repeat(20_000)}b`;
    const patterns = [
      "https://example.com/*",
      "https://example.com/:a/:b/:c/:d/:e/:f/:g/:h",
      "https://example.com/a/a/a/a/a/a/a/a/a/a/a/a/a/a/a/:last?",
      "https://*.example.com/*",
    ];
    const started = performance.now();
    const results = Array.map(patterns, (pattern) =>
      Option.isSome(matchReferencePattern(compiled(pattern), hostile)),
    );
    const elapsed = performance.now() - started;

    expect(hostile.length).toBeGreaterThan(40_000);
    expect(results).toEqual([true, false, false, false]);
    expect(elapsed).toBeLessThan(250);
  });

  it("orders patterns by literal characters, then catch-all last, then wildcard count", () => {
    const patterns = [
      "https://github.com/:owner/:repo/*",
      "https://{*.}?github.com/:owner/:repo/pull/:number",
      "https://github.com/:owner/:repo/pull/:number",
      "https://github.com/:owner/:repo/pull/:number/files",
      "https://github.com/:owner/:repo/:section?",
    ];
    const sorted = Array.sort(Array.map(patterns, compiled), compareReferencePatternSpecificity);

    expect(Array.map(sorted, (pattern) => pattern.source)).toEqual([
      "https://github.com/:owner/:repo/pull/:number/files",
      "https://github.com/:owner/:repo/pull/:number",
      "https://{*.}?github.com/:owner/:repo/pull/:number",
      "https://github.com/:owner/:repo/:section?",
      "https://github.com/:owner/:repo/*",
    ]);
  });

  it("ranks a catch-all below every pattern without one at equal literal length", () => {
    const patterns = [
      "https://github.com/*",
      "https://github.com/:a/:b/:c/:d",
      "https://github.com/:a/:b",
    ];
    const sorted = Array.sort(Array.map(patterns, compiled), compareReferencePatternSpecificity);

    expect(Array.map(sorted, (pattern) => pattern.source)).toEqual([
      "https://github.com/:a/:b",
      "https://github.com/:a/:b/:c/:d",
      "https://github.com/*",
    ]);
  });
});
