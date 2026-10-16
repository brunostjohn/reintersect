import type { ExternalReferenceAttrs } from "@reintersect/tiptap/isomorphic";
import type { Contexts } from "#lib/svelte/index.ts";
import type { IntegrationReferencePlacement } from "#svelte/editor/suggestions/slashMenu/integration/types.ts";
import { isIntegrationReferenceUrl } from "@reintersect/effect/schema/externalReferences";
import {
  ExternalReferenceAttrsSchema,
  parseReferenceUrl,
  webReferenceDisplayUrl,
} from "@reintersect/tiptap/isomorphic";
import { Option, Schema } from "effect";
import { getIntegrationInsertTarget } from "#svelte/editor/suggestions/slashMenu/integration/adapter.ts";
import { getExternalReferenceAdapter } from "#svelte/nodes/externalReference/adapter.ts";
import { getIntegrationReferencePasteAdapter } from "#svelte/nodes/externalReference/providers/integration/pasteAdapter.ts";

export interface AppReferenceClaims {
  readonly claims: (href: string) => boolean;
  readonly claim: (href: string) => Promise<ExternalReferenceAttrs | undefined>;
}

export interface PendingClaim {
  readonly fallback: ExternalReferenceAttrs;
  readonly resolve: AppReferenceClaims["claim"];
}

export interface PastedReference {
  readonly attrs: ExternalReferenceAttrs | undefined;
  readonly href: string;
}

export interface PastedClaim {
  readonly attrs: ExternalReferenceAttrs | undefined;
  readonly claim: PendingClaim | undefined;
}

export interface SettleClaimOptions {
  readonly href: string;
  readonly claim: PendingClaim;
  readonly scopeKey: () => string | undefined;
  readonly settle: (attrs: ExternalReferenceAttrs) => void;
}

const decodeAttrs = Schema.decodeUnknownOption(ExternalReferenceAttrsSchema);

export const appReferenceAttrsOf = ({ identifier, url }: IntegrationReferencePlacement) =>
  decodeAttrs({ provider: "integration", identifier, url, title: webReferenceDisplayUrl(url) });

export const appReferenceClaimsOf = (contexts: Contexts) => {
  const adapter = getIntegrationReferencePasteAdapter(contexts);
  const references = getExternalReferenceAdapter(contexts);
  if (!adapter) return undefined;

  const unclaimedByProviders = (href: string) =>
    parseReferenceUrl(href, {
      appOrigins: references?.appOrigins ?? [],
      shareOrigins: references?.shareOrigins,
    })?.provider === "web";

  return {
    claims: (href) =>
      adapter.claimable && isIntegrationReferenceUrl(href) && unclaimedByProviders(href),
    claim: (href) =>
      adapter.claim({ url: href, target: getIntegrationInsertTarget(contexts) }).then(
        (placement) =>
          placement ? Option.getOrUndefined(appReferenceAttrsOf(placement)) : undefined,
        () => undefined,
      ),
  } satisfies AppReferenceClaims;
};

export const pastedClaimOf = (
  appReferences: AppReferenceClaims | undefined,
  { attrs, href }: PastedReference,
): PastedClaim =>
  attrs?.provider === "web" && appReferences?.claims(href)
    ? { attrs: undefined, claim: { fallback: attrs, resolve: appReferences.claim } }
    : { attrs, claim: undefined };

export const settleClaim = ({ href, claim, scopeKey, settle }: SettleClaimOptions) => {
  const scope = scopeKey();

  void claim
    .resolve(href)
    .then((claimed) => settle(claimed && scope === scopeKey() ? claimed : claim.fallback));
};
