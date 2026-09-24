import type { ExternalReferenceDetails } from "@reintersect/effect/schema";
import type { ExternalReferenceAttrs } from "@reintersect/tiptap/isomorphic";
import { parseExternalReferenceUrl } from "@reintersect/effect/schema/externalReferences";
import { referenceProviders } from "#svelte/nodes/externalReference/providers/index.ts";

export const referencePresentation = (attrs: ExternalReferenceAttrs) => {
  const provider = referenceProviders[attrs.provider];

  return { providerName: provider.label, typeLabel: provider.typeLabel(attrs) };
};

export const referenceDetailLabel = (details: ExternalReferenceDetails): string =>
  referenceProviders[details.provider].detailLabel(details);

export const referenceDetailIdentity = (details: ExternalReferenceDetails) =>
  referenceProviders[details.provider].detailIdentity(details);

export const referenceNavigationDetails = (
  details: ExternalReferenceDetails,
  nodeUrl: string | undefined,
) => {
  const parsed = nodeUrl === undefined ? undefined : parseExternalReferenceUrl(nodeUrl);
  const address = details.url ?? nodeUrl ?? "";

  return {
    ...details,
    url: `${address.split("#")[0]}${parsed ? new URL(parsed.url).hash : ""}`,
  };
};
