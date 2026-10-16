import type { ExternalReferenceAttrs } from "@reintersect/tiptap/isomorphic";
import type { IntegrationInsertTarget } from "#svelte/editor/suggestions/slashMenu/integration/types.ts";
import type { IntegrationReferencePasteAdapter } from "#svelte/nodes/externalReference/providers/integration/types.ts";
import { describe, expect, it, vi } from "vitest";
import { appReferenceClaimsOf, pastedClaimOf, settleClaim } from "./appReferenceClaims";

const PASTE_ADAPTER_KEY = Symbol.for("@reintersect/tiptap/integration-reference-paste-adapter");
const INSERT_TARGET_KEY = Symbol.for("@reintersect/tiptap/integration-insert-target");
const EXTERNAL_REFERENCE_ADAPTER_KEY = Symbol.for("@reintersect/tiptap/external-reference-adapter");

const DEPLOY_URL = "https://deploys.example.com/acme/dpl_1";
const PLACEMENT = { identifier: "app_deploys:deployment:dpl_1", url: DEPLOY_URL };
const CIRCLE: IntegrationInsertTarget = { kind: "circle", circleId: "circle-1" };

interface ClaimsOptions {
  readonly claimable?: boolean;
  readonly claim?: IntegrationReferencePasteAdapter["claim"];
}

const claimsOf = ({
  claimable = true,
  claim = () => Promise.resolve(PLACEMENT),
}: ClaimsOptions) => {
  const adapter = { claimable, claim: vi.fn(claim) };
  const claims = appReferenceClaimsOf(
    new Map<unknown, unknown>([
      [PASTE_ADAPTER_KEY, adapter],
      [INSERT_TARGET_KEY, () => CIRCLE],
      [EXTERNAL_REFERENCE_ADAPTER_KEY, { appOrigins: ["https://app.reintersect.com"] }],
    ]),
  );

  return { adapter, claims };
};

describe("appReferenceClaimsOf", () => {
  it("offers nothing without an installed apps adapter", () => {
    expect(appReferenceClaimsOf(new Map())).toBeUndefined();
  });

  it("asks apps only about https links no built-in provider claims", () => {
    const { claims } = claimsOf({});

    expect(claims?.claims(DEPLOY_URL)).toBe(true);
    expect(claims?.claims("http://deploys.example.com/acme/dpl_1")).toBe(false);
    expect(claims?.claims("https://linear.app/acme/issue/REI-123")).toBe(false);
    expect(claims?.claims("https://github.com/acme/web/pull/42")).toBe(false);
    expect(claims?.claims("https://app.reintersect.com/circles/product/conversation/post-1")).toBe(
      false,
    );
  });

  it("asks apps nothing while no installed app declares a reference", () => {
    const { claims } = claimsOf({ claimable: false });

    expect(claims?.claims(DEPLOY_URL)).toBe(false);
  });

  it("turns a claim into chip attrs that carry only the link's host and path", async () => {
    const { adapter, claims } = claimsOf({});

    await expect(claims?.claim(DEPLOY_URL)).resolves.toStrictEqual({
      provider: "integration",
      identifier: PLACEMENT.identifier,
      url: DEPLOY_URL,
      title: "deploys.example.com/acme/dpl_1",
    });
    expect(adapter.claim).toHaveBeenCalledExactlyOnceWith({ url: DEPLOY_URL, target: CIRCLE });
  });

  it("settles to no claim when the app passes or the lookup fails", async () => {
    const unclaimed = claimsOf({ claim: () => Promise.resolve(undefined) });
    const failed = claimsOf({ claim: () => Promise.reject(new Error("offline")) });

    await expect(unclaimed.claims?.claim(DEPLOY_URL)).resolves.toBeUndefined();
    await expect(failed.claims?.claim(DEPLOY_URL)).resolves.toBeUndefined();
  });
});

const WEB_ATTRS: ExternalReferenceAttrs = {
  provider: "web",
  identifier: DEPLOY_URL,
  url: DEPLOY_URL,
  title: null,
};

const APP_ATTRS: ExternalReferenceAttrs = {
  provider: "integration",
  identifier: PLACEMENT.identifier,
  url: DEPLOY_URL,
  title: "deploys.example.com/acme/dpl_1",
};

describe("pastedClaimOf", () => {
  it("holds a web link back while an app may claim it, keeping the web chip as the fallback", () => {
    const { claims } = claimsOf({});
    const pasted = pastedClaimOf(claims, { attrs: WEB_ATTRS, href: DEPLOY_URL });

    expect(pasted.attrs).toBeUndefined();
    expect(pasted.claim?.fallback).toBe(WEB_ATTRS);
  });

  it("leaves links alone when no app can claim them", () => {
    const linear: ExternalReferenceAttrs = { ...WEB_ATTRS, provider: "linear" };

    expect(pastedClaimOf(undefined, { attrs: WEB_ATTRS, href: DEPLOY_URL })).toStrictEqual({
      attrs: WEB_ATTRS,
      claim: undefined,
    });
    expect(pastedClaimOf(claimsOf({}).claims, { attrs: linear, href: DEPLOY_URL })).toStrictEqual({
      attrs: linear,
      claim: undefined,
    });
  });
});

describe("settleClaim", () => {
  const settled = (options: { claimed?: ExternalReferenceAttrs; scopes: ReadonlyArray<string> }) =>
    new Promise<ExternalReferenceAttrs>((resolve) => {
      const scopes = [...options.scopes];

      settleClaim({
        href: DEPLOY_URL,
        claim: { fallback: WEB_ATTRS, resolve: () => Promise.resolve(options.claimed) },
        scopeKey: () => scopes.shift(),
        settle: resolve,
      });
    });

  it("places the app's reference when the workspace is unchanged", async () => {
    await expect(settled({ claimed: APP_ATTRS, scopes: ["ws-1", "ws-1"] })).resolves.toBe(
      APP_ATTRS,
    );
  });

  it("falls back to the web chip when the app passes or the workspace changed", async () => {
    await expect(settled({ scopes: ["ws-1", "ws-1"] })).resolves.toBe(WEB_ATTRS);
    await expect(settled({ claimed: APP_ATTRS, scopes: ["ws-1", "ws-2"] })).resolves.toBe(
      WEB_ATTRS,
    );
  });
});
