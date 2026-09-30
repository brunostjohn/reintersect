import type { ExternalReferenceDetails } from "@reintersect/effect/schema";
import type { ExternalReferenceAdapter } from "#svelte/nodes/externalReference/types.ts";
import {
  callRecapLocation,
  parsePublicRecapUrl,
  parseReintersectReferenceUrl,
} from "@reintersect/effect/schema/externalReferences";
import {
  type CallClipIdentity,
  type ExternalReferenceAttrs,
  ExternalReferenceAttrsSchema,
} from "@reintersect/tiptap/isomorphic";
import { Option, Schema } from "effect";

export interface ResolvedCallReference {
  readonly attrs: ExternalReferenceAttrs;
  readonly identity: CallClipIdentity;
}

interface CallReferenceOfOptions {
  readonly details: ExternalReferenceDetails;
  readonly url: string;
  readonly timelineOriginMs: number | null;
}

const callReferenceOf = ({ details, url, timelineOriginMs }: CallReferenceOfOptions) => {
  if (details.provider !== "reintersect" || details.kind !== "call" || details.access !== "full") {
    return undefined;
  }

  const location = callRecapLocation(url);
  const attrs = Schema.decodeUnknownOption(ExternalReferenceAttrsSchema)({
    provider: "reintersect",
    identifier: `call:${details.identifier}`,
    url,
    title: details.title,
  });

  return location === undefined || Option.isNone(attrs) || location.callId !== details.identifier
    ? undefined
    : {
        attrs: attrs.value,
        identity: { ...location, title: details.title, timelineOriginMs },
      };
};

export const isSharedCallUrl = (adapter: ExternalReferenceAdapter | undefined, url: string) =>
  adapter?.resolveCallShare !== undefined &&
  parsePublicRecapUrl(url, { extraOrigins: adapter.shareOrigins ?? [] }) !== undefined;

export const resolveSharedCall = (
  adapter: ExternalReferenceAdapter | undefined,
  url: string,
): Promise<ResolvedCallReference | undefined> =>
  adapter?.resolveCallShare && isSharedCallUrl(adapter, url)
    ? adapter.resolveCallShare(url).then(
        ({ details, timelineOriginMs }) =>
          callReferenceOf({ details, url: details.url, timelineOriginMs }),
        () => undefined,
      )
    : Promise.resolve(undefined);

export const appCallTarget = (adapter: ExternalReferenceAdapter | undefined, url: string) => {
  const target = parseReintersectReferenceUrl(url, { extraOrigins: adapter?.appOrigins ?? [] });

  return target?.kind === "call" ? target : undefined;
};

export const resolveAppCall = (
  adapter: ExternalReferenceAdapter | undefined,
  url: string,
): Promise<ResolvedCallReference | undefined> => {
  const target = appCallTarget(adapter, url);

  return adapter && target
    ? adapter.resolve(target).then(
        (details) => callReferenceOf({ details, url: target.url, timelineOriginMs: null }),
        () => undefined,
      )
    : Promise.resolve(undefined);
};

export const resolveCallUrl = (adapter: ExternalReferenceAdapter | undefined, url: string) =>
  isSharedCallUrl(adapter, url) ? resolveSharedCall(adapter, url) : resolveAppCall(adapter, url);
