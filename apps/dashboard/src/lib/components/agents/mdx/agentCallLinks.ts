import type { ExternalReferenceAttrs } from "@reintersect/tiptap/isomorphic";
import { parsePublicRecapUrl } from "@reintersect/effect/schema/externalReferences";
import { parseReferenceUrl } from "@reintersect/tiptap/isomorphic";
import { Array } from "effect";
import { APP_ORIGINS, SHARE_ORIGINS } from "$lib/externalReferences/origins";

const CALL_IDENTIFIER_PREFIX = "call:";

export type AgentCallLink =
  | { readonly kind: "app"; readonly attrs: ExternalReferenceAttrs }
  | { readonly kind: "share"; readonly href: string };

export const agentCallLink = (href: string): AgentCallLink | undefined => {
  if (parsePublicRecapUrl(href, { extraOrigins: SHARE_ORIGINS }) !== undefined) {
    return { kind: "share", href };
  }

  const attrs = parseReferenceUrl(href, { appOrigins: APP_ORIGINS });

  return attrs?.provider === "reintersect" && attrs.identifier.startsWith(CALL_IDENTIFIER_PREFIX)
    ? { kind: "app", attrs }
    : undefined;
};

export const isStandaloneLink = (markdown: string, raw: string) =>
  Array.some(markdown.split("\n"), (line) => line.trim() === raw.trim());
