import type { StoryEvidenceRef } from "#stories/jobs/types";
import type { CitedBlock, CitingStoriesOptions, CitingStory } from "./types.ts";
import { PrismaService } from "@reintersect/database";
import { Array, Effect, Option, Record, Schema } from "effect";
import { STORY_EVIDENCE_REF_KINDS, StoryEvidenceRefSchema } from "#stories/jobs/contract";
import { idsOfKind, normalizeEvidenceRefs } from "./refs.ts";

const citationRefsWhere = (refs: ReadonlyArray<StoryEvidenceRef>) =>
  Array.filterMap(STORY_EVIDENCE_REF_KINDS, (refKind) =>
    Option.map(
      Option.liftPredicate(idsOfKind(refs, refKind), Array.isNonEmptyReadonlyArray),
      (refIds) => ({ refKind, refId: { in: [...refIds] } }),
    ),
  );

export const citingBlocks = Effect.fn("stories.purge.citingBlocks")(function* ({
  organizationId,
  refs,
}: CitingStoriesOptions) {
  const db = yield* PrismaService;

  const byKind = citationRefsWhere(refs);

  if (!Array.isNonEmptyReadonlyArray(byKind)) return Array.empty<CitedBlock>();

  return yield* db.storyCitation.findMany({
    where: { organizationId, OR: byKind },
    distinct: ["storyId", "blockId"],
    select: { storyId: true, blockId: true },
  });
});

export const citingStories = Effect.fn("stories.purge.citingStories")(function* ({
  organizationId,
  refs,
}: CitingStoriesOptions) {
  const db = yield* PrismaService;

  const byKind = citationRefsWhere(refs);

  if (!Array.isNonEmptyReadonlyArray(byKind)) return Array.empty<CitingStory>();

  const rows = yield* db.storyCitation.findMany({
    where: { organizationId, OR: byKind },
    distinct: ["storyId", "refKind", "refId"],
    select: { storyId: true, refKind: true, refId: true },
  });
  const cited = Array.filterMap(rows, ({ storyId, refKind, refId }) =>
    Option.map(
      Schema.decodeUnknownOption(StoryEvidenceRefSchema)({ kind: refKind, id: refId }),
      (ref) => ({ storyId, ref }),
    ),
  );

  yield* Effect.annotateCurrentSpan("stories.purge.citation_rows", rows.length);

  return Array.filterMap(
    Record.toEntries(Array.groupBy(cited, ({ storyId }) => storyId)),
    ([storyId, entries]) =>
      Option.map(
        Option.liftPredicate(
          normalizeEvidenceRefs(Array.map(entries, ({ ref }) => ref)),
          Array.isNonEmptyArray,
        ),
        (storyRefs): CitingStory => ({ storyId, refs: storyRefs }),
      ),
  );
});
