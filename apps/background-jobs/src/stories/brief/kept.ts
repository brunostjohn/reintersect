import type { StoryBriefSentence } from "@reintersect/effect/schema";
import type { StoryBriefEvidenceKind, StoryBriefReadable } from "./types.ts";
import { PrismaService } from "@reintersect/database";
import { Prisma } from "@reintersect/database/generatedClient";
import { StoryBriefSentencesSchema } from "@reintersect/effect/schema";
import { Array, Effect, HashSet, Option, Schema } from "effect";
import { audienceOf } from "#stories/assign/candidates";
import { whenAny } from "#stories/assign/rows";
import { sentencesVisibleTo } from "./sentences.ts";
import { BRIEF_SOURCE_SELECT, briefSourceOf } from "./sources.ts";
import { loadBriefAccess, passesGateFor, readableRefsFor } from "./viewers.ts";

const citedIds = (sentences: ReadonlyArray<StoryBriefSentence>, kind: StoryBriefEvidenceKind) =>
  Array.dedupe(
    Array.flatMap(sentences, ({ sources }) =>
      Array.filterMap(sources, (source) =>
        Option.liftPredicate(source.id, () => source.kind === kind),
      ),
    ),
  );

interface LoadCitedStoriesOptions {
  readonly organizationId: string;
  readonly sentences: ReadonlyArray<StoryBriefSentence>;
}

const loadCitedStories = Effect.fn("stories.brief.loadCitedStories")(function* ({
  organizationId,
  sentences,
}: LoadCitedStoriesOptions) {
  const db = yield* PrismaService;

  const storyIds = Array.dedupe(Array.flatMap(sentences, ({ storyIds: cited }) => cited));
  const rows = yield* whenAny(
    storyIds,
    db.story.findMany({
      where: {
        id: { in: storyIds },
        organizationId,
        dismissedAt: null,
        mergedIntoStoryId: null,
        archivedAt: null,
      },
      select: {
        id: true,
        audienceKind: true,
        audienceTeamId: true,
        audiencePairAId: true,
        audiencePairBId: true,
        audienceAgentConversationId: true,
        audienceMemberId: true,
        sources: {
          where: {
            state: "active",
            OR: [
              { kind: "conversation", postId: { in: citedIds(sentences, "conversation") } },
              { kind: "decision", decisionId: { in: citedIds(sentences, "decision") } },
              { kind: "call", callId: { in: citedIds(sentences, "call") } },
              {
                kind: "agentChat",
                agentConversationId: { in: citedIds(sentences, "agentChat") },
              },
            ],
          },
          select: BRIEF_SOURCE_SELECT,
        },
      },
    }),
  );

  return Array.filterMap(rows, (row) =>
    Option.map(
      audienceOf(row),
      (audience): StoryBriefReadable => ({
        id: row.id,
        audience,
        docGates: [],
        sources: Array.filterMap(row.sources, briefSourceOf),
      }),
    ),
  );
});

interface KeepReadableOptions {
  readonly organizationId: string;
  readonly where: Prisma.MemberStoryBriefWhereInput;
}

const keepReadable = Effect.fn("stories.brief.keepReadable")(function* ({
  organizationId,
  where,
}: KeepReadableOptions) {
  const db = yield* PrismaService;

  const rows = yield* db.memberStoryBrief.findMany({
    where: { ...where, organizationId },
    select: { id: true, memberId: true, sentences: true },
  });
  const decoded = Array.map(rows, (row) => ({
    ...row,
    stored: Schema.decodeUnknownOption(StoryBriefSentencesSchema)(row.sentences),
  }));
  const everySentence = Array.flatMap(decoded, ({ stored }) =>
    Option.getOrElse(stored, () => Array.empty<StoryBriefSentence>()),
  );
  const stories = yield* loadCitedStories({ organizationId, sentences: everySentence });
  const access = yield* loadBriefAccess({
    organizationId,
    stories,
    sentenceGates: Array.dedupe(Array.flatMap(everySentence, ({ accessGates }) => accessGates)),
  });
  const active = HashSet.fromIterable(access.memberIds);
  const checked = Array.map(decoded, ({ id, memberId, stored }) => {
    const before = Option.getOrElse(stored, () => Array.empty<StoryBriefSentence>());
    const sentences = sentencesVisibleTo({
      sentences: before,
      readable: readableRefsFor({ access, stories, memberId }),
      passes: passesGateFor(access, memberId),
    });

    return {
      id,
      before: before.length,
      sentences,
      removed:
        !HashSet.has(active, memberId) ||
        Option.isNone(stored) ||
        (Array.isNonEmptyReadonlyArray(before) && Array.isEmptyReadonlyArray(sentences)),
    };
  });
  const [kept, removed] = Array.partition(checked, ({ removed: gone }) => gone);
  const removedIds = Array.map(removed, ({ id }) => id);
  const updates = Array.filter(kept, ({ before, sentences }) => sentences.length < before);

  yield* Effect.annotateCurrentSpan({
    "stories.brief.kept_checked": rows.length,
    "stories.brief.kept_removed": removedIds.length,
    "stories.brief.kept_narrowed": updates.length,
  });

  if (Array.isEmptyReadonlyArray(removedIds) && Array.isEmptyReadonlyArray(updates)) return;

  yield* db.memberStoryBrief
    .deleteMany({ where: { id: { in: removedIds } } })
    .pipe(Effect.when(() => Array.isNonEmptyReadonlyArray(removedIds)));
  yield* db
    .$executeRaw(Prisma.sql`
      UPDATE "MemberStoryBrief" AS brief
      SET "sentences" = kept."sentences", "updatedAt" = (now() AT TIME ZONE 'UTC')
      FROM jsonb_to_recordset(
        ${JSON.stringify(Array.map(updates, ({ id, sentences }) => ({ id, sentences })))}::jsonb
      ) AS kept("id" text, "sentences" jsonb)
      WHERE brief."id" = kept."id"
    `)
    .pipe(Effect.when(() => Array.isNonEmptyReadonlyArray(updates)));
});

export interface KeepBriefsReadableOptions {
  readonly organizationId: string;
  readonly windowEndedAt: number;
}

export const keepBriefsReadable = ({ organizationId, windowEndedAt }: KeepBriefsReadableOptions) =>
  keepReadable({ organizationId, where: { windowEndedAt: { not: new Date(windowEndedAt) } } });

export interface KeepMemberBriefsReadableOptions {
  readonly organizationId: string;
  readonly memberId: string;
}

export const keepMemberBriefsReadable = ({
  organizationId,
  memberId,
}: KeepMemberBriefsReadableOptions) =>
  keepReadable({ organizationId, where: { memberId } }).pipe(
    Effect.withSpan("stories.brief.keepMemberReadable", {
      attributes: { "stories.brief.member_id": memberId },
    }),
  );
