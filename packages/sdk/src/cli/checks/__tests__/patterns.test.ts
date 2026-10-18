import type { AppSpec, ReferenceSpec } from "#app/specTypes";
import { describe, expect, it } from "@effect/vitest";
import { defineReference } from "@reintersect/sdk/app";
import { patternFindings } from "#cli/checks/patterns";
import { goodApp } from "./fixtures";
import { codes } from "./support";

const resolve = ({ params }: { readonly params: Readonly<Record<string, string>> }) => ({
  externalId: Object.values(params).join("/"),
  title: "Item",
});

interface LinkOptions {
  readonly domains?: ReadonlyArray<string>;
  readonly egress?: ReadonlyArray<string>;
}

const linkSpec = (
  options: LinkOptions,
  references: ReadonlyArray<{ readonly "~spec": ReferenceSpec }>,
): AppSpec => ({
  ...goodApp["~spec"],
  options: {
    ...goodApp["~spec"].options,
    domains: options.domains ?? [],
    egress: options.egress ?? [],
  },
  references: references.map((reference) => reference["~spec"]),
});

describe("reintersect check reference patterns", () => {
  it.each(["co.nz", "com.cn"])("rejects wildcards over the country suffix %s", (suffix) => {
    const spec = linkSpec({ egress: [`*.${suffix}`] }, []);

    expect(codes(patternFindings(spec))).toStrictEqual(["egress-public-suffix"]);
  });

  it("accepts patterns on claimed, registrable hosts", () => {
    const spec = linkSpec({ domains: ["tickets.example.com"] }, [
      defineReference("ticket", {
        patterns: { ticket: "https://tickets.example.com/t/:id" },
        resolve,
      }),
    ]);

    expect(patternFindings(spec)).toStrictEqual([]);
  });

  it("rejects wildcards over a private suffix the in-app fallback list misses", () => {
    const spec = linkSpec({ domains: ["example.com"] }, [
      defineReference("store", { patterns: { store: "https://*.myshopify.com/:id" }, resolve }),
    ]);

    expect(codes(patternFindings(spec))).toContain("pattern-invalid");
  });

  it("reports overlapping patterns across kinds and unclaimed hosts", () => {
    const spec = linkSpec({ domains: ["example.com"] }, [
      defineReference("issue", {
        patterns: { issue: "https://github.com/:owner/:repo/issues/:number" },
        resolve,
      }),
      defineReference("repo", { patterns: { any: "https://github.com/:owner/:repo/*" }, resolve }),
    ]);

    const findings = patternFindings(spec);

    expect(codes(findings).sort()).toStrictEqual(["pattern-host-unclaimed", "pattern-overlap"]);
    expect(findings.find(({ code }) => code === "pattern-overlap")).toMatchObject({
      severity: "warning",
    });
  });

  it.each(["tasks.example.com", "example.org"])(
    "notes the placeholder host %s instead of warning about it",
    (host) => {
      const spec = linkSpec({}, [
        defineReference("task", { patterns: { task: `https://${host}/t/:id` }, resolve }),
      ]);

      expect(patternFindings(spec)).toMatchObject([
        { code: "pattern-host-placeholder", severity: "info" },
      ]);
    },
  );

  it("rejects outbound wildcards that span a public suffix", () => {
    const spec = linkSpec({ egress: ["*.github.io"] }, []);

    expect(codes(patternFindings(spec))).toStrictEqual(["egress-public-suffix"]);
  });

  it("checks the host of a socket destination for public suffixes too", () => {
    const spanning = linkSpec({ egress: ["tls://*.github.io:443"] }, []);
    const registrable = linkSpec({ egress: ["postgres://*.db.example.com:5432"] }, []);

    expect(codes(patternFindings(spanning))).toStrictEqual(["egress-public-suffix"]);
    expect(codes(patternFindings(registrable))).toStrictEqual([]);
  });

  it.each(["co.nz", "anything.ck"])("refuses to claim the public suffix %s", (domain) => {
    const spec = linkSpec({ domains: [domain] }, []);

    expect(codes(patternFindings(spec))).toStrictEqual(["domain-public-suffix"]);
  });

  it("claims a registrable domain under a wildcard suffix", () => {
    const spec = linkSpec({ domains: ["www.ck", "example.co.nz"], egress: ["*.example.com"] }, []);

    expect(patternFindings(spec)).toStrictEqual([]);
  });
});
