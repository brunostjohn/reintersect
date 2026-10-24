import type { DiscoverBackfillOptions, ProcessBackfillOptions } from "./types";
import { PrismaService } from "@reintersect/database";
import { PostReplyHintCitationsSchema } from "@reintersect/effect/schema";
import { Array, Effect, Option, Schema } from "effect";
import { replyHintSources } from "#memory/replyHintSources";
import { defineBackfill } from "./definition";
import { MEDIA_PAGE_SIZE, mediaPage, workspaceFilter } from "./mediaDiscovery";

const decodeCitations = Schema.decodeUnknownOption(PostReplyHintCitationsSchema);

const discoverUnlinkedHints = Effect.fn("backfills.postReplyHintSources.discover")(function* (
  request: DiscoverBackfillOptions,
) {
  const db = yield* PrismaService;

  const hints = yield* db.postReplyHint.findMany({
    where: {
      id: request.cursor?.after ? { gt: request.cursor.after } : undefined,
      organizationId: workspaceFilter(request.scope),
      status: "answered",
      createdAt: { lte: request.cutoff },
      sources: { none: {} },
    },
    select: { id: true, organizationId: true },
    orderBy: { id: "asc" },
    take: MEDIA_PAGE_SIZE,
  });

  return mediaPage({
    request,
    phases: 1,
    items: Array.map(hints, ({ id, organizationId }) => ({
      kind: "replyHint",
      id,
      workspaceIds: [organizationId],
      attributes: {},
    })),
  });
});

const linkHintSources = Effect.fn("backfills.postReplyHintSources.process")(function* (
  request: ProcessBackfillOptions,
) {
  const db = yield* PrismaService;

  yield* Effect.annotateCurrentSpan("hintId", request.target.id);

  const hint = yield* db.postReplyHint
    .findFirst({
      where: {
        AND: [
          { id: request.target.id, status: "answered" },
          { organizationId: workspaceFilter(request.scope) },
        ],
      },
      select: { id: true, citations: true },
    })
    .pipe(Effect.map(Option.fromNullable));

  if (Option.isNone(hint)) {
    return { status: "skipped", reason: "missing_or_out_of_scope" } as const;
  }

  const citations = decodeCitations(hint.value.citations);

  if (Option.isNone(citations)) {
    return { status: "skipped", reason: "unreadable_citations" } as const;
  }

  const sources = yield* replyHintSources(citations.value);

  if (!Array.isNonEmptyArray(sources)) {
    return { status: "skipped", reason: "no_message_sources" } as const;
  }

  const { count } = yield* db.postReplyHintSource.createMany({
    data: Array.map(sources, (source) => ({ hintId: hint.value.id, ...source })),
    skipDuplicates: true,
  });

  return { status: "succeeded", metrics: { linked: count } } as const;
});

export const PostReplyHintSourcesBackfill = defineBackfill({
  id: "post-reply-hint-sources",
  title: "Reply hint sources",
  description:
    "Link each answered reply hint to the chat messages its memory sources point at, so a hint shows who wrote each source and what they said without copying any of it into the hint.",
  completion:
    "Every answered reply hint that cites a message that still exists has a source row for it.",
  version: 1,
  maxConcurrency: 4,
  parameters: Schema.Struct({}),
  discover: discoverUnlinkedHints,
  process: linkHintSources,
});
