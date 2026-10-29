import type { StoryReadBlock } from "@reintersect/story-doc";
import type { StoryNodeJson } from "@reintersect/tiptap/isomorphic/story/attrs";
import type { DroppedMachineTextOptions, PurgeStoryDocOptions } from "./types.ts";
import { StoryBlockIdSchema } from "@reintersect/story-doc";
import { STORY_BLOCK_ID_ATTR } from "@reintersect/tiptap/isomorphic/story/attrs";
import { Array, Effect, HashMap, Option, Schema } from "effect";
import { StoryCollabClient } from "#stories/collab/client";
import { StoryDocPurge } from "./types.ts";

const textOf = (node: StoryNodeJson): string =>
  node.text ?? Array.join(Array.map(node.content ?? [], textOf), "");

const blockTexts = (node: StoryNodeJson): ReadonlyArray<readonly [string, string]> => [
  ...Option.toArray(
    Option.map(
      Schema.decodeUnknownOption(StoryBlockIdSchema)(node.attrs?.[STORY_BLOCK_ID_ATTR]),
      (blockId) => [blockId, textOf(node)] as const,
    ),
  ),
  ...Array.flatMap(node.content ?? [], blockTexts),
];

export const purgeTargetsOf = (blocks: ReadonlyArray<StoryReadBlock>) => {
  const machine = Array.filterMap(blocks, ({ blockId, origin }) =>
    Option.map(
      Option.filter(
        Option.fromNullable(origin),
        ({ owner, humanAuthored }) => owner !== "person" && !humanAuthored,
      ),
      ({ lastHumanEditAt }) => ({ blockId, edited: lastHumanEditAt !== null }),
    ),
  );

  return {
    machineBlockIds: Array.map(machine, ({ blockId }) => blockId),
    deletableBlockIds: Array.filterMap(machine, ({ blockId, edited }) =>
      Option.liftPredicate(blockId, () => !edited),
    ),
  };
};

export const droppedMachineText = ({ result, machineBlockIds }: DroppedMachineTextOptions) => {
  const before = HashMap.fromIterable(Array.flatMap(result.before, blockTexts));
  const after = HashMap.fromIterable(Array.flatMap(result.after, blockTexts));

  return Array.some(machineBlockIds, (blockId) =>
    Option.exists(
      HashMap.get(before, blockId),
      (text) => text.length > 0 && !Option.contains(HashMap.get(after, blockId), text),
    ),
  );
};

export const purgeStoryDoc = Effect.fn("stories.purge.doc")(
  function* ({ storyId, refs, writeId }: PurgeStoryDocOptions) {
    const collab = yield* StoryCollabClient;

    const core = yield* collab.read({ storyId, request: { gates: null } });
    const { machineBlockIds, deletableBlockIds } = purgeTargetsOf(core.blocks);
    const written = yield* collab.write({
      storyId,
      request: {
        origin: {
          kind: "purge",
          writeId,
          passGate: null,
          revisionId: null,
          steerId: null,
          requestedByMemberId: null,
        },
        ops: [{ _tag: "purgeEvidence", refs, machineBlockIds, deletableBlockIds }],
        durability: "persisted",
      },
    });
    const applied = Array.findFirst(written.results, (result) =>
      result._tag === "applied" ? Option.some(result) : Option.none(),
    );

    yield* Effect.annotateCurrentSpan({
      "story.id": storyId,
      "stories.purge.refs": refs.length,
      "stories.purge.machine_blocks": machineBlockIds.length,
      "stories.purge.deletable_blocks": deletableBlockIds.length,
      "stories.purge.applied": Option.isSome(applied),
    });

    return Option.match(applied, {
      onNone: () => StoryDocPurge.Rejected({ storyId }),
      onSome: (result) =>
        StoryDocPurge.Purged({
          storyId,
          changedBlocks: result.blockIds.length,
          droppedMachineText: droppedMachineText({ result, machineBlockIds }),
          result,
        }),
    });
  },
  Effect.catchTag("StoryCollabNotFoundError", ({ storyId }) =>
    Effect.succeed(StoryDocPurge.Missing({ storyId })),
  ),
);
