import type { ExternalReferenceTarget } from "@reintersect/effect/schema";
import type { ExternalReferenceAttrs } from "@reintersect/tiptap/isomorphic";
import {
  integrationReferenceTargetOf,
  parseExternalReferenceIdentifier,
  parseExternalReferenceUrl,
  parseReintersectReferenceLocation,
  parseWebReferenceUrl,
} from "@reintersect/effect/schema/externalReferences";

const connectorTargetOfAttrs = (attrs: ExternalReferenceAttrs) => {
  const parsed = parseExternalReferenceUrl(attrs.url);
  if (parsed) return parsed;

  const identity = parseExternalReferenceIdentifier(attrs.identifier);

  return identity?.provider === "linear"
    ? ({ provider: "linear", identifier: identity.identifier } satisfies ExternalReferenceTarget)
    : undefined;
};

export const referenceTargetOfAttrs = (attrs: ExternalReferenceAttrs) => {
  if (attrs.provider === "web") return parseWebReferenceUrl(attrs.url);
  if (attrs.provider === "reintersect") return parseReintersectReferenceLocation(attrs.url);
  if (attrs.provider === "integration") return integrationReferenceTargetOf(attrs);

  return connectorTargetOfAttrs(attrs);
};
