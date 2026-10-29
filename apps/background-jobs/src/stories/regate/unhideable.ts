import type { PurgeUnhideableOptions } from "./types.ts";
import { Array, Effect, HashMap, HashSet, Option } from "effect";
import { StoryCollabClient } from "#stories/collab/client";
import { purgeTargetsOf } from "#stories/purge/doc";
import { normalizeEvidenceRefs } from "#stories/purge/refs";

const PURGE_WRITE_SUFFIX = ":purge";

export const purgeUnhideable = Effect.fn("stories.regate.purgeUnhideable")(function* ({
  storyId,
  writeId,
  blockIds,
  citations,
  blocks,
  outermost,
}: PurgeUnhideableOptions) {
  const collab = yield* StoryCollabClient;

  const unresolved = HashSet.fromIterable(blockIds);
  const topOf = (blockId: string) =>
    Option.getOrElse(HashMap.get(outermost, blockId), () => blockId);
  const tops = HashSet.map(unresolved, topOf);
  const refs = normalizeEvidenceRefs(
    Array.filterMap(citations, ({ blockId, ref }) =>
      Option.liftPredicate(ref, () => HashSet.has(unresolved, blockId)),
    ),
  );
  const { machineBlockIds, deletableBlockIds } = purgeTargetsOf(
    Array.filter(blocks, ({ blockId }) => HashSet.has(tops, topOf(blockId))),
  );

  if (!(Array.isNonEmptyReadonlyArray(refs) && Array.isNonEmptyReadonlyArray(blockIds))) {
    return false;
  }

  const written = yield* collab.write({
    storyId,
    request: {
      origin: {
        kind: "purge",
        writeId: `${writeId}${PURGE_WRITE_SUFFIX}`,
        passGate: null,
        revisionId: null,
        steerId: null,
        requestedByMemberId: null,
      },
      ops: [
        {
          _tag: "purgeEvidence",
          refs,
          machineBlockIds,
          deletableBlockIds,
          withinBlockIds: blockIds,
        },
      ],
      durability: "persisted",
    },
  });

  yield* Effect.annotateCurrentSpan({
    "story.id": storyId,
    "stories.regate.purged_blocks": blockIds.length,
    "stories.regate.purged_refs": refs.length,
  });

  return Array.some(written.results, ({ _tag }) => _tag === "applied");
});
