import type {
  ConnectorResourceProviderValue,
  ExternalReferenceTarget,
} from "@reintersect/effect/schema";
import type { ExternalReferenceAttrs } from "@reintersect/tiptap/isomorphic";
import type { JSONContent } from "@tiptap/core";
import { useQuery } from "@reintersect/database/zero/react";
import { connectorResourceDetailsOf, externalRefOfTarget } from "@reintersect/effect/schema";
import {
  parseExternalReferenceUrl,
  parseReintersectReferenceLocation,
  parseWebReferenceUrl,
} from "@reintersect/effect/schema/externalReferences";
import { plainTextFromContent } from "@reintersect/tiptap/isomorphic";
import { queries } from "@reintersect/zero";
import { Match, Option } from "effect";

const INTEGRATION_PROVIDERS: Record<
  ExternalReferenceTarget["provider"],
  ConnectorResourceProviderValue
> = {
  github: "Github",
  linear: "Linear",
  granola: "Granola",
  web: "Web",
  reintersect: "Reintersect",
};

const targetOf = (attrs: ExternalReferenceAttrs) =>
  Match.value(attrs.provider).pipe(
    Match.when("web", () => parseWebReferenceUrl(attrs.url)),
    Match.when("reintersect", () => parseReintersectReferenceLocation(attrs.url)),
    Match.orElse(() => parseExternalReferenceUrl(attrs.url)),
  );

const lookupOf = (target: ExternalReferenceTarget) => ({
  provider: INTEGRATION_PROVIDERS[target.provider],
  externalRef: externalRefOfTarget(target),
  url: target.provider === "reintersect" ? "" : ((target.url ?? "").split("#")[0] ?? ""),
});

const postTitle = (title: unknown) =>
  title ? plainTextFromContent(title as JSONContent).trim() || undefined : undefined;

const coverImageOf = (details: unknown) =>
  connectorResourceDetailsOf(details).pipe(
    Option.flatMap((decoded) =>
      decoded._tag === "web" && decoded.crawlStatus === "ready" && decoded.image
        ? Option.some({ webPageId: decoded.webPageId, ...decoded.image })
        : Option.none(),
    ),
    Option.getOrUndefined,
  );

export const useLiveReference = (attrs: ExternalReferenceAttrs) => {
  const target = targetOf(attrs);
  const [row] = useQuery(target && queries.connectorResources.byRef(lookupOf(target)));
  const [post] = useQuery(
    target?.provider === "reintersect" &&
      target.kind === "post" &&
      queries.posts.reference({ postId: target.identifier }),
  );

  return {
    title:
      attrs.provider === "reintersect"
        ? (attrs.title ?? postTitle(post?.title))
        : row?.title.trim() || undefined,
    removed: row?.goneAt != null,
    description: row?.description.trim() || undefined,
    image: row ? coverImageOf(row.details) : undefined,
  };
};
