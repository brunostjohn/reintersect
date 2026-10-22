import type { ExternalReferenceAdapter } from "#svelte/nodes/externalReference/types.ts";
import { parsePublicLinkUrl } from "@reintersect/effect/schema/permalinkUrls";
import { ExternalReferenceAttrsSchema } from "@reintersect/tiptap/isomorphic";
import { Option, Schema } from "effect";
import { referenceDetailIdentity } from "#svelte/nodes/externalReference/presentation.ts";
import { resolveCallUrl } from "./callReferenceResolve";

export const isResolvablePublicLinkUrl = (url: string, shareOrigins: ReadonlyArray<string>) => {
  const kind = parsePublicLinkUrl(url, { extraOrigins: shareOrigins })?.kind;

  return kind === "post" || kind === "decision" || kind === "agentChat";
};

export const isPublicLinkUrl = (adapter: ExternalReferenceAdapter | undefined, url: string) =>
  adapter?.resolvePublicLinkShare !== undefined &&
  isResolvablePublicLinkUrl(url, adapter.shareOrigins ?? []);

export const resolvePastedLink = (adapter: ExternalReferenceAdapter | undefined, url: string) =>
  adapter?.resolvePublicLinkShare && isPublicLinkUrl(adapter, url)
    ? adapter.resolvePublicLinkShare(url).then(
        (details) =>
          Option.getOrUndefined(
            Schema.decodeUnknownOption(ExternalReferenceAttrsSchema)({
              provider: details.provider,
              ...referenceDetailIdentity(details),
            }),
          ),
        () => undefined,
      )
    : resolveCallUrl(adapter, url).then((resolved) => resolved?.attrs);
