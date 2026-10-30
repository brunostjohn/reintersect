import type { Prisma } from "@reintersect/database";
import type { StorySourceKind } from "@reintersect/effect/schema";
import type { CascadeUnit } from "#stories/assign/types";
import { PrismaService } from "@reintersect/database";
import { ParsedStoryGate, parseStoryGate } from "@reintersect/effect/schema";
import { Array, Effect, HashSet, Option, pipe } from "effect";
import { PUBLISHED_COMMENT, PUBLISHED_DM } from "#lib/publishedMessages";
import { STORY_PERSON_AUTHOR } from "#stories/units/authors";

const LIVE_COMMENT = {
  ...PUBLISHED_COMMENT,
  internal: false,
  author: STORY_PERSON_AUTHOR,
  chatArchiveMessage: { is: null },
} satisfies Prisma.TeamMessageBoardPostCommentWhereInput;

const LIVE_CONVERSATION = {
  OR: [
    { fromChat: false, author: STORY_PERSON_AUTHOR, chatArchiveMessage: { is: null } },
    { comments: { some: LIVE_COMMENT } },
  ],
} satisfies Prisma.TeamMessageBoardPostWhereInput;

const IMPORTED_CONVERSATION = {
  OR: [
    { chatArchiveMessage: { isNot: null } },
    { comments: { some: { chatArchiveMessage: { isNot: null } } } },
  ],
} satisfies Prisma.TeamMessageBoardPostWhereInput;

export interface DmSpan {
  readonly memberAId: string;
  readonly memberBId: string;
  readonly from: Date;
  readonly to: Date;
}

export interface StoryProvenance {
  readonly postIds: ReadonlyArray<string>;
  readonly dmSpans: ReadonlyArray<DmSpan>;
  readonly liveSources: number;
}

interface ProvenanceRow {
  readonly kind: StorySourceKind;
  readonly postId: Option.Option<string>;
  readonly dmSpan: Option.Option<DmSpan>;
}

export interface StorySourceProvenanceRow {
  readonly kind: StorySourceKind;
  readonly postId: string | null;
  readonly dmMemberAId: string | null;
  readonly dmMemberBId: string | null;
  readonly occurredAt: Date;
  readonly lastActivityAt: Date;
}

const STORY_SOURCE_PROVENANCE_SELECT = {
  kind: true,
  postId: true,
  dmMemberAId: true,
  dmMemberBId: true,
  occurredAt: true,
  lastActivityAt: true,
} satisfies Prisma.StorySourceSelect;

const provenanceOf = (rows: ReadonlyArray<ProvenanceRow>): StoryProvenance => ({
  postIds: Array.getSomes(
    Array.map(rows, ({ kind, postId }) => Option.filter(postId, () => kind === "conversation")),
  ),
  dmSpans: Array.getSomes(
    Array.map(rows, ({ kind, dmSpan }) => Option.filter(dmSpan, () => kind === "dmWindow")),
  ),
  liveSources: Array.filter(
    rows,
    ({ kind, postId, dmSpan }) =>
      !(
        (kind === "conversation" && Option.isSome(postId)) ||
        (kind === "dmWindow" && Option.isSome(dmSpan))
      ),
  ).length,
});

export const unitProvenance = (units: ReadonlyArray<CascadeUnit>) =>
  provenanceOf(
    Array.map(units, ({ kind, sourceId, gate, startedAt, lastActivityAt }) => ({
      kind,
      postId: Option.some(sourceId),
      dmSpan: pipe(
        gate,
        Option.map(parseStoryGate),
        Option.filter(ParsedStoryGate.$is("Pair")),
        Option.map(({ memberAId, memberBId }) => ({
          memberAId,
          memberBId,
          from: startedAt,
          to: lastActivityAt,
        })),
      ),
    })),
  );

export const sourceProvenance = (sources: ReadonlyArray<StorySourceProvenanceRow>) =>
  provenanceOf(
    Array.map(
      sources,
      ({ kind, postId, dmMemberAId, dmMemberBId, occurredAt, lastActivityAt }) => ({
        kind,
        postId: Option.fromNullable(postId),
        dmSpan: Option.map(
          Option.all([Option.fromNullable(dmMemberAId), Option.fromNullable(dmMemberBId)]),
          ([memberAId, memberBId]) => ({
            memberAId,
            memberBId,
            from: occurredAt,
            to: lastActivityAt,
          }),
        ),
      }),
    ),
  );

export const loadImportedConversations = Effect.fn("stories.provenance.conversations")(function* (
  postIds: ReadonlyArray<string>,
) {
  const db = yield* PrismaService;

  const ids = Array.dedupe(postIds);

  if (!Array.isNonEmptyReadonlyArray(ids)) return HashSet.empty<string>();

  const rows = yield* db.teamMessageBoardPost.findMany({
    where: { id: { in: ids }, ...IMPORTED_CONVERSATION, NOT: LIVE_CONVERSATION },
    select: { id: true },
  });

  return HashSet.fromIterable(Array.map(rows, ({ id }) => id));
});

const hasLiveDm = Effect.fn("stories.provenance.liveDm")(function* (spans: ReadonlyArray<DmSpan>) {
  const db = yield* PrismaService;

  if (!Array.isNonEmptyReadonlyArray(spans)) return false;

  const live = yield* db.memberChatMessage.findFirst({
    where: {
      ...PUBLISHED_DM,
      kind: "message",
      chatImportDirectMessage: { is: null },
      OR: Array.map(spans, ({ memberAId, memberBId, from, to }) => ({
        createdAt: { gte: from, lte: to },
        OR: [
          { fromMemberId: memberAId, toMemberId: memberBId },
          { fromMemberId: memberBId, toMemberId: memberAId },
        ],
      })),
    },
    select: { id: true },
  });

  return live !== null;
});

export const isImportedOnly = Effect.fn("stories.provenance.importedOnly")(function* ({
  postIds,
  dmSpans,
  liveSources,
}: StoryProvenance) {
  const ids = Array.dedupe(postIds);

  if (liveSources > 0 || (ids.length === 0 && dmSpans.length === 0)) return false;

  const imported = yield* loadImportedConversations(ids);

  if (HashSet.size(imported) < ids.length) return false;

  return !(yield* hasLiveDm(dmSpans));
});

export const isImportedHistoryStory = Effect.fn("stories.provenance.story")(function* (
  storyId: string,
) {
  const db = yield* PrismaService;

  const sources = yield* db.storySource.findMany({
    where: { storyId, state: "active" },
    select: STORY_SOURCE_PROVENANCE_SELECT,
  });

  return yield* isImportedOnly(sourceProvenance(sources));
});
