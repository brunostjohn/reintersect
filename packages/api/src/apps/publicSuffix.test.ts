import { Array, Either, Option, Schema } from "effect";
import { describe, expect, it } from "vitest";
import { ReintersectAppManifestSchema } from "./manifest";
import { validateReintersectAppManifest } from "./manifestRules";
import { compileReferencePattern } from "./patterns";
import {
  fallbackPublicSuffixList,
  publicSuffixList,
  REINTERSECT_APP_FALLBACK_PUBLIC_SUFFIXES,
} from "./publicSuffix";

const manifestWith = (egressHosts: ReadonlyArray<string>) =>
  Schema.decodeUnknownSync(ReintersectAppManifestSchema)({
    schemaVersion: 1,
    name: "Deploys",
    slug: "deploys",
    hosting: "self",
    endpoint: { url: "https://deploys.example.com/reintersect" },
    scopes: [],
    egressHosts,
    domains: [],
    env: [],
    blocks: [],
    references: [],
    messageActions: [],
    events: [],
  });

const patternReason = (pattern: string) =>
  Option.map(
    Either.getLeft(compileReferencePattern(pattern, { publicSuffixes: publicSuffixList })),
    ({ reason }) => reason,
  );

describe("publicSuffixList", () => {
  it.each(["co.nz", "com.cn", "CO.NZ", "vercel.app", "github.io", "anything.ck", "com", "nz"])(
    "treats %s as a public suffix",
    (domain) => {
      expect(publicSuffixList.isPublicSuffix(domain)).toBe(true);
    },
  );

  it.each(["example.co.nz", "example.com.cn", "www.ck", "acme.vercel.app", "example.com"])(
    "treats %s as registrable",
    (domain) => {
      expect(publicSuffixList.isPublicSuffix(domain)).toBe(false);
    },
  );

  it("is never looser than the fallback list the SDK checks in the app", () => {
    expect(
      Array.every(REINTERSECT_APP_FALLBACK_PUBLIC_SUFFIXES, publicSuffixList.isPublicSuffix),
    ).toBe(true);
    expect(fallbackPublicSuffixList.isPublicSuffix("co.nz")).toBe(false);
  });

  it.each(["https://*.co.nz/*", "https://*.com.cn/:id", "https://{*.}?co.nz/:id"])(
    "rejects the reference pattern %s",
    (pattern) => {
      expect(patternReason(pattern)).toStrictEqual(Option.some("public-suffix-wildcard"));
    },
  );

  it("accepts a wildcard under a registrable domain", () => {
    expect(patternReason("https://*.example.co.nz/:id")).toStrictEqual(Option.none());
  });

  it.each(["*.co.nz", "*.com.cn"])("rejects the outbound host %s in a manifest", (host) => {
    const result = validateReintersectAppManifest(manifestWith([host]), {
      publicSuffixes: publicSuffixList,
    });

    expect(Either.getLeft(result).pipe(Option.map(({ reason }) => reason))).toStrictEqual(
      Option.some("public-suffix-host"),
    );
  });
});
