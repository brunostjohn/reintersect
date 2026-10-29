import type { ExternalReferenceTarget } from "@reintersect/effect/schema";
import type { ExternalReferenceAttrs } from "@reintersect/tiptap/isomorphic";
import type { JSONContent } from "@tiptap/core";
import { useQuery } from "@reintersect/database/zero/react";
import { userDisplayName } from "@reintersect/effect/clientUtils";
import {
  connectorResourceProviderOfTarget,
  externalRefOfTarget,
} from "@reintersect/effect/schema/connectorReferences";
import {
  connectorResourceDetailsOf,
  connectorResourceStateOf,
  referenceDetailsOfRecord,
} from "@reintersect/effect/schema/connectorResourceProjection";
import {
  integrationReferenceTargetOf,
  parseExternalReferenceUrl,
  parseReintersectReferenceLocation,
  parseWebReferenceUrl,
} from "@reintersect/effect/schema/externalReferences";
import { plainTextFromContent, storyReferenceTitle } from "@reintersect/tiptap/isomorphic";
import { queries } from "@reintersect/zero";
import { Match, Option } from "effect";
import { useMemo } from "react";

export type LiveReferenceStatus = "loading" | "ready" | "placeholder" | "removed" | "error";

const targetOf = (attrs: ExternalReferenceAttrs) =>
  Match.value(attrs.provider).pipe(
    Match.when("web", () => parseWebReferenceUrl(attrs.url)),
    Match.when("reintersect", () => parseReintersectReferenceLocation(attrs.url)),
    Match.when("integration", () => integrationReferenceTargetOf(attrs)),
    Match.orElse(() => parseExternalReferenceUrl(attrs.url)),
  );

const lookupOf = (target: ExternalReferenceTarget) => ({
  provider: connectorResourceProviderOfTarget(target.provider),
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

const dateOf = (value: number | null) => (value === null ? null : new Date(value));

interface StatusOptions {
  readonly targeted: boolean;
  readonly gone: boolean;
  readonly ready: boolean;
  readonly row: boolean;
  readonly query: string;
}

const statusOf = ({ targeted, gone, ready, row, query }: StatusOptions): LiveReferenceStatus => {
  if (gone) return "removed";
  if (ready) return "ready";
  if (query === "error") return "error";
  if (row || !targeted || query === "complete") return "placeholder";

  return "loading";
};

export const useLiveReference = (attrs: ExternalReferenceAttrs) => {
  const target = targetOf(attrs);
  const [row, query] = useQuery(target && queries.connectorResources.byRef(lookupOf(target)));
  const reintersect = target?.provider === "reintersect" ? target : undefined;
  const [post] = useQuery(
    reintersect?.kind === "post" && queries.posts.reference({ postId: reintersect.identifier }),
  );
  const [story] = useQuery(
    reintersect?.kind === "story" && queries.stories.reference({ storyId: reintersect.identifier }),
  );
  const [person] = useQuery(
    reintersect?.kind === "person" && queries.people.person({ memberId: reintersect.identifier }),
  );
  const [circle] = useQuery(
    reintersect?.kind === "circle" &&
      queries.circles.findBySlug({ teamSlug: reintersect.identifier }),
  );
  const record = useMemo(
    () =>
      row && {
        ...row,
        externalCreatedAt: dateOf(row.externalCreatedAt),
        externalUpdatedAt: dateOf(row.externalUpdatedAt),
        syncedAt: dateOf(row.syncedAt),
      },
    [row],
  );
  const details = useMemo(
    () => (record ? Option.getOrUndefined(referenceDetailsOfRecord(record)) : undefined),
    [record],
  );
  const reintersectTitle =
    postTitle(post?.title) ??
    Option.getOrUndefined(Option.flatMap(Option.fromNullable(story), storyReferenceTitle)) ??
    (userDisplayName(person?.user, "") || undefined) ??
    (circle?.name.trim() || undefined);

  return {
    title:
      attrs.provider === "reintersect"
        ? (attrs.title ?? reintersectTitle)
        : row?.title.trim() || undefined,
    removed: row?.goneAt != null,
    description: row?.description.trim() || undefined,
    image: row ? coverImageOf(row.details) : undefined,
    details,
    resourceState: record ? connectorResourceStateOf(record) : undefined,
    status: statusOf({
      targeted: target !== undefined,
      gone: row?.goneAt != null,
      ready: details !== undefined,
      row: row !== undefined,
      query: query.type,
    }),
  };
};
