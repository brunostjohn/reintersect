import type { ExternalReferenceDetails } from "@reintersect/effect/schema";
import type { ExternalReferenceAttrs } from "@reintersect/tiptap/isomorphic";
import {
  callReferenceAnchor,
  parseExternalReferenceUrl,
} from "@reintersect/effect/schema/externalReferences";
import { referenceProviders } from "#svelte/nodes/externalReference/providers/index.ts";

export const referencePresentation = (attrs: ExternalReferenceAttrs) => {
  const provider = referenceProviders[attrs.provider];

  return { providerName: provider.label, typeLabel: provider.typeLabel(attrs) };
};

export const referenceDetailLabel = (details: ExternalReferenceDetails): string =>
  referenceProviders[details.provider].detailLabel(details);

export const referenceDetailIdentity = (details: ExternalReferenceDetails) =>
  referenceProviders[details.provider].detailIdentity(details);

const hashOf = (value: string | undefined) =>
  value !== undefined && URL.canParse(value) ? new URL(value).hash : "";

const withoutHash = (value: string) => value.split("#")[0] ?? "";

const anchoredCallPathOf = (nodeUrl: string | undefined) => {
  if (nodeUrl === undefined || callReferenceAnchor(nodeUrl) === undefined) return undefined;

  const url = new URL(nodeUrl);

  return `${url.pathname}${url.search}`;
};

const appPathOf = (address: string, nodeUrl: string | undefined) => {
  if (!URL.canParse(address)) return address;

  const url = new URL(address);

  return anchoredCallPathOf(nodeUrl) ?? `${url.pathname}${hashOf(nodeUrl) || url.hash}`;
};

const connectorHashOf = (nodeUrl: string | undefined) => {
  const parsed = nodeUrl === undefined ? undefined : parseExternalReferenceUrl(nodeUrl);

  return parsed ? new URL(parsed.url).hash : "";
};

export const referenceNavigationDetails = (
  details: ExternalReferenceDetails,
  nodeUrl: string | undefined,
) => {
  const address = details.url ?? nodeUrl ?? "";

  if (details.provider === "reintersect") return { ...details, url: appPathOf(address, nodeUrl) };
  if (details.provider === "web")
    return { ...details, url: `${withoutHash(address)}${hashOf(nodeUrl)}` };

  return { ...details, url: `${withoutHash(address)}${connectorHashOf(nodeUrl)}` };
};
