import type { ReferenceInstall } from "./types";
import { describe, expect, it } from "@effect/vitest";
import { Array, Option } from "effect";
import { matchReferenceUrl, referencePatternIndex } from "./matcher";

const OWNER_ORG = "org_owner";

const OTHER_ORG = "org_other";

interface InstallOptions {
  readonly installId?: string;
  readonly appId?: string;
  readonly kind?: ReferenceInstall["kind"];
  readonly organizationId?: string;
  readonly distribution?: ReferenceInstall["app"]["distribution"];
  readonly verifiedDomains?: ReadonlyArray<string>;
  readonly patterns: ReadonlyArray<readonly [string, string]>;
  readonly referenceKind?: string;
}

const install = ({
  installId = "install_1",
  appId = "app_1",
  kind = "Workspace",
  organizationId = OWNER_ORG,
  distribution = "Private",
  verifiedDomains = [],
  patterns,
  referenceKind = "deployment",
}: InstallOptions): ReferenceInstall => ({
  installId,
  appId,
  kind,
  organizationId,
  app: { organizationId: OWNER_ORG, distribution },
  verifiedDomains,
  references: [
    {
      kind: referenceKind,
      title: "Deployment",
      searchable: false,
      hasBlock: false,
      patterns: Array.map(patterns, ([id, pattern]) => ({ id, pattern })),
    },
  ],
});

const matched = (installs: ReadonlyArray<ReferenceInstall>, url: string) =>
  Option.map(matchReferenceUrl(referencePatternIndex(installs), url), ({ entry, params }) => ({
    appId: entry.appId,
    patternId: entry.patternId,
    params,
  }));

describe("referencePatternIndex specificity", () => {
  it("prefers the pattern with more literal characters, then fewer wildcards", () => {
    const installs = [
      install({
        patterns: [
          ["tab", "https://deploys.example.com/:team/:project/:tab?"],
          ["project", "https://deploys.example.com/:team/:project"],
          ["literal", "https://deploys.example.com/acme/:project"],
          ["logs", "https://deploys.example.com/:team/:project/logs"],
        ],
      }),
    ];

    expect(matched(installs, "https://deploys.example.com/acme/web")).toStrictEqual(
      Option.some({ appId: "app_1", patternId: "literal", params: { project: "web" } }),
    );
    expect(matched(installs, "https://deploys.example.com/globex/web")).toStrictEqual(
      Option.some({
        appId: "app_1",
        patternId: "project",
        params: { team: "globex", project: "web" },
      }),
    );
    expect(matched(installs, "https://deploys.example.com/globex/web/logs")).toStrictEqual(
      Option.some({
        appId: "app_1",
        patternId: "logs",
        params: { team: "globex", project: "web" },
      }),
    );
    expect(matched(installs, "https://deploys.example.com/globex/web/settings")).toStrictEqual(
      Option.some({
        appId: "app_1",
        patternId: "tab",
        params: { team: "globex", project: "web", tab: "settings" },
      }),
    );
  });

  it("ranks a catch-all below specific patterns with the same literal characters", () => {
    const installs = [
      install({
        patterns: [
          ["rest", "https://deploys.example.com/*"],
          ["project", "https://deploys.example.com/:team/:project"],
        ],
      }),
    ];

    expect(matched(installs, "https://deploys.example.com/acme/web")).toStrictEqual(
      Option.some({
        appId: "app_1",
        patternId: "project",
        params: { team: "acme", project: "web" },
      }),
    );
    expect(matched(installs, "https://deploys.example.com/acme/web/logs")).toStrictEqual(
      Option.some({ appId: "app_1", patternId: "rest", params: { rest: "acme/web/logs" } }),
    );
  });

  it("breaks a specificity tie by install precedence", () => {
    const pattern = [["deploy", "https://deploys.example.com/:id"]] as const;
    const installs = [
      install({ installId: "install_dev", appId: "app_dev", kind: "DevMember", patterns: pattern }),
      install({ installId: "install_ws", appId: "app_ws", patterns: pattern }),
    ];

    expect(
      Option.map(matched(installs, "https://deploys.example.com/1"), (m) => m.appId),
    ).toStrictEqual(Option.some("app_dev"));
  });
});

describe("referencePatternIndex domain verification", () => {
  const linkApp = (options: Partial<InstallOptions> = {}) =>
    install({
      distribution: "Link",
      patterns: [
        ["exact", "https://app.deploys.io/:id"],
        ["wildcard", "https://*.status.io/incidents/:id"],
      ],
      ...options,
    });

  it("keeps a link-distributed app's patterns off until a covering domain is verified", () => {
    expect(matched([linkApp()], "https://app.deploys.io/1")).toStrictEqual(Option.none());
    expect(
      Option.isSome(
        matched([linkApp({ verifiedDomains: ["deploys.io"] })], "https://app.deploys.io/1"),
      ),
    ).toBe(true);
    expect(
      matched([linkApp({ verifiedDomains: ["other.io"] })], "https://app.deploys.io/1"),
    ).toStrictEqual(Option.none());
  });

  it("covers a wildcard host only with its suffix or a parent domain", () => {
    expect(
      Option.isSome(
        matched(
          [linkApp({ verifiedDomains: ["status.io"] })],
          "https://acme.status.io/incidents/7",
        ),
      ),
    ).toBe(true);
    expect(
      matched(
        [linkApp({ verifiedDomains: ["acme.status.io"] })],
        "https://acme.status.io/incidents/7",
      ),
    ).toStrictEqual(Option.none());
  });

  it("lets private apps and dev installs in the app's own workspace skip verification", () => {
    expect(
      Option.isSome(
        matched(
          [install({ patterns: [["id", "https://app.deploys.io/:id"]] })],
          "https://app.deploys.io/1",
        ),
      ),
    ).toBe(true);
    expect(
      Option.isSome(matched([linkApp({ kind: "DevMember" })], "https://app.deploys.io/1")),
    ).toBe(true);
    expect(
      matched(
        [install({ organizationId: OTHER_ORG, patterns: [["id", "https://app.deploys.io/:id"]] })],
        "https://app.deploys.io/1",
      ),
    ).toStrictEqual(Option.none());
  });
});

describe("referencePatternIndex grammar and URL guards", () => {
  it("never indexes a wildcard over a public suffix or an invalid pattern", () => {
    const installs = [
      install({
        patterns: [
          ["psl", "https://*.vercel.app/*"],
          ["country-psl", "https://*.co.nz/*"],
          ["country-optional-psl", "https://{*.}?com.cn/:id"],
          ["regex", "https://example.com/:id(\\d+)"],
          ["insecure", "http://example.com/:id"],
        ],
      }),
    ];

    expect(referencePatternIndex(installs)).toStrictEqual([]);
  });

  it("indexes a wildcard under a registrable domain of a country suffix", () => {
    const installs = [install({ patterns: [["shop", "https://*.acme.co.nz/orders/:id"]] })];

    expect(Array.map(referencePatternIndex(installs), ({ patternId }) => patternId)).toEqual([
      "shop",
    ]);
  });

  it("matches https URLs only, without credentials, ports or oversized input", () => {
    const installs = [install({ patterns: [["id", "https://example.com/:id"]] })];

    expect(Option.isSome(matched(installs, "https://example.com/1"))).toBe(true);
    expect(matched(installs, "http://example.com/1")).toStrictEqual(Option.none());
    expect(matched(installs, "https://user:pass@example.com/1")).toStrictEqual(Option.none());
    expect(matched(installs, "https://example.com:8443/1")).toStrictEqual(Option.none());
    expect(matched(installs, `https://example.com/${"a".repeat(3000)}`)).toStrictEqual(
      Option.none(),
    );
    expect(matched(installs, "not a url")).toStrictEqual(Option.none());
  });
});

describe("referencePatternIndex ReDoS safety", () => {
  it("rejects the catastrophic wildcard pattern before it can reach a matcher", () => {
    const installs = [install({ patterns: [["redos", "https://example.com/*a*a*a*a*a*a*a*a*b"]] })];

    expect(referencePatternIndex(installs)).toStrictEqual([]);
  });

  it("matches adversarial URLs against many parameter-heavy patterns in linear time", () => {
    const patterns = Array.makeBy(
      50,
      (n) => [`p${n}`, `https://h${n}.example.com/:a/:b/:c/:d/:e/:f/:g/*`] as const,
    );
    const index = referencePatternIndex([install({ patterns })]);
    const urls = Array.makeBy(
      200,
      (n) =>
        `https://h${n % 50}.example.com/${Array.join(Array.replicate(`${"a".repeat(30)}b`, 60), "/")}`,
    );
    const misses = Array.makeBy(200, (n) => `https://h${n % 50}.example.com/${"a".repeat(1900)}`);
    const startedAt = performance.now();
    const results = Array.map([...urls, ...misses], (url) => matchReferenceUrl(index, url));
    const elapsed = performance.now() - startedAt;

    expect(index).toHaveLength(50);
    expect(Array.filter(results, Option.isSome)).toHaveLength(200);
    expect(elapsed).toBeLessThan(2000);
  });
});
