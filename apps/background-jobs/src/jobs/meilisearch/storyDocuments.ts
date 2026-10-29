import type { MeiliStoryDocument } from "@reintersect/effect/types";
import type { StoryNodeJson } from "@reintersect/tiptap/isomorphic/story/attrs";
import type { JSONContent } from "@tiptap/core";
import type { StoryDocumentPlan, StorySearchRow } from "./storyDocumentPlan";
import { PrismaService } from "@reintersect/database";
import { convertToPlainText } from "@reintersect/tiptap/server";
import { Array, Effect, Either, HashSet, Option, pipe } from "effect";
import { StoryCollabClient } from "#stories/collab/client";
import { getReindexWhere } from "./reindexPage";
import {
  LIVE_STORY_WHERE,
  planStoryDocuments,
  STORY_SEARCH_SELECT,
  storyIdOfDocument,
} from "./storyDocumentPlan";

export const STORY_TEXT_MAX_LENGTH = 12_000;

export const STORY_REINDEX_PAGE_SIZE = 50;

const STORY_REINDEX_CONCURRENCY = 2;

const jsonContentOf = ({ content, marks, ...rest }: StoryNodeJson): JSONContent => ({
  ...rest,
  ...(marks === undefined ? {} : { marks: Array.map(marks, (mark) => ({ ...mark })) }),
  ...(content === undefined ? {} : { content: Array.map(content, jsonContentOf) }),
});

export const buildStoryDocuments = Effect.fn("meilisearch.buildStoryDocuments")(function* ({
  story,
  slots,
}: StoryDocumentPlan) {
  const collab = yield* StoryCollabClient;

  return yield* Effect.forEach(slots, (slot) =>
    collab.read({ storyId: story.id, request: { gates: Option.toArray(slot.gate) } }).pipe(
      Effect.flatMap((read) => convertToPlainText("story", jsonContentOf(read.doc))),
      Effect.map(
        (text) =>
          ({
            id: slot.id,
            orgId: story.organizationId,
            storyId: story.id,
            gate: Option.getOrNull(slot.gate),
            workspace: slot.workspace,
            readerMemberIds: slot.readerMemberIds,
            emoji: story.emoji,
            title: story.title,
            phase: story.phase,
            whereStands: story.whereStands,
            text: text.slice(0, STORY_TEXT_MAX_LENGTH),
            lastActivityAt: story.lastActivityAt.getTime(),
          }) satisfies MeiliStoryDocument,
      ),
    ),
  );
});

const reindexStory = (story: StorySearchRow) => {
  const kept = () => Effect.succeed(Either.right(Array.empty<MeiliStoryDocument>()));
  const unbuildable = ({ _tag }: { readonly _tag: string }) =>
    Effect.succeed(Either.left({ errorTag: _tag, id: story.id }));

  return planStoryDocuments(story).pipe(
    Effect.flatMap(buildStoryDocuments),
    Effect.map((documents) => Either.right(documents)),
    Effect.catchTags({
      StoryCollabNotConfiguredError: kept,
      StoryCollabNotFoundError: kept,
      StoryCollabUnavailableError: unbuildable,
      StoryCollabRejectedError: unbuildable,
      StoryCollabDecodeError: unbuildable,
      ConvertToTextError: unbuildable,
    }),
  );
};

export const loadStoryDocumentsPage = Effect.fn("meilisearch.loadStoryDocumentsPage")(function* (
  cursor: Option.Option<string>,
) {
  const db = yield* PrismaService;

  const stories = yield* db.story.findMany({
    select: STORY_SEARCH_SELECT,
    orderBy: { id: "asc" },
    take: STORY_REINDEX_PAGE_SIZE,
    where: { ...LIVE_STORY_WHERE, ...getReindexWhere(cursor) },
  });
  const results = yield* Effect.forEach(stories, reindexStory, {
    concurrency: STORY_REINDEX_CONCURRENCY,
  });

  return {
    documents: Array.flatten(Array.getRights(results)),
    nextCursor: pipe(
      Array.last(stories),
      Option.filter(() => stories.length === STORY_REINDEX_PAGE_SIZE),
      Option.map(({ id }) => id),
    ),
    skipped: Array.getLefts(results),
  };
});

export const loadLiveStoryDocumentIds = Effect.fn("meilisearch.loadLiveStoryDocumentIds")(
  function* (documentIds: ReadonlyArray<string>) {
    const db = yield* PrismaService;

    const stories = yield* db.story.findMany({
      select: STORY_SEARCH_SELECT,
      where: {
        ...LIVE_STORY_WHERE,
        id: { in: Array.dedupe(Array.map(documentIds, storyIdOfDocument)) },
      },
    });
    const plans = yield* Effect.forEach(stories, planStoryDocuments);
    const live = HashSet.fromIterable(
      Array.flatMap(plans, ({ slots }) => Array.map(slots, ({ id }) => id)),
    );

    return Array.filter(documentIds, (id) => HashSet.has(live, id));
  },
);
