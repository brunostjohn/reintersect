import type { StoryGate } from "@reintersect/effect/schema";
import type { StoryAgentOp, StoryReadBlock } from "@reintersect/story-doc";
import type { StoryNodeJson } from "@reintersect/tiptap/isomorphic/story/attrs";
import type { RegateDocSource, RegateStoryDocOptions, RegateWriteIdOptions } from "./types.ts";
import { createHash } from "node:crypto";
import { StoryBlockIdSchema } from "@reintersect/story-doc";
import { STORY_BLOCK_ID_ATTR } from "@reintersect/tiptap/isomorphic/story/attrs";
import { Array, Effect, HashMap, HashSet, Number, Option, Order, Schema } from "effect";
import { StoryCollabClient } from "#stories/collab/client";
import { heldCheck, needsNarrowing, safeGates } from "./narrow.ts";
import { reconcileStoryReactions } from "./reactions.ts";
import { StoryDocRegate } from "./types.ts";
import { purgeUnhideable } from "./unhideable.ts";

const REGATE_WRITE_DIGEST_LENGTH = 32;

interface SendGatesOptions {
  readonly storyId: string;
  readonly requestKey: string;
  readonly step: "gate" | "outer";
  readonly gate: StoryGate;
  readonly blockIds: ReadonlyArray<string>;
}

interface GateSourceOptions {
  readonly storyId: string;
  readonly requestKey: string;
  readonly source: RegateDocSource;
  readonly blockIds: ReadonlyArray<string>;
  readonly blocks: ReadonlyArray<StoryReadBlock>;
  readonly outermost: HashMap.HashMap<string, string>;
}

export const regateWriteId = ({
  storyId,
  requestKey,
  step,
  gate,
  blockIds,
}: RegateWriteIdOptions) => {
  const digest = createHash("sha256")
    .update(Array.join([step, gate, ...Array.sort(Array.dedupe(blockIds), Order.string)], "\n"))
    .digest("hex");

  return `regate:${storyId}:${requestKey}:${digest.slice(0, REGATE_WRITE_DIGEST_LENGTH)}`;
};

const blockIdOf = (node: StoryNodeJson) =>
  Schema.decodeUnknownOption(StoryBlockIdSchema)(node.attrs?.[STORY_BLOCK_ID_ATTR]);

const blockIdsWithin = (node: StoryNodeJson): ReadonlyArray<string> => [
  ...Option.toArray(blockIdOf(node)),
  ...Array.flatMap(node.content ?? [], blockIdsWithin),
];

export const outermostBlocks = (doc: StoryNodeJson) =>
  HashMap.fromIterable(
    Array.flatMap(doc.content ?? [], (top) =>
      Option.match(blockIdOf(top), {
        onNone: () => [],
        onSome: (topId) => Array.map(blockIdsWithin(top), (blockId) => [blockId, topId] as const),
      }),
    ),
  );

const sendGates = Effect.fn("stories.regate.sendGates")(function* ({
  storyId,
  requestKey,
  step,
  gate,
  blockIds,
}: SendGatesOptions) {
  const collab = yield* StoryCollabClient;

  const ordered = Array.sort(Array.dedupe(blockIds), Order.string);

  if (!Array.isNonEmptyReadonlyArray(ordered)) return { gated: 0, rejected: Array.empty<string>() };

  const written = yield* collab.write({
    storyId,
    request: {
      origin: {
        kind: "agent",
        writeId: regateWriteId({ storyId, requestKey, step, gate, blockIds: ordered }),
        passGate: null,
        revisionId: null,
        steerId: null,
        requestedByMemberId: null,
      },
      ops: Array.map(
        ordered,
        (blockId): StoryAgentOp => ({ _tag: "gateContent", blockIds: [blockId], ranges: [], gate }),
      ),
      durability: "persisted",
    },
  });

  return {
    gated: Array.filter(
      written.results,
      (result) => result._tag === "applied" && Array.isNonEmptyReadonlyArray(result.blockIds),
    ).length,
    rejected: Array.filterMap(written.results, (result) =>
      result._tag === "rejected" && result.reason !== "blockNotFound"
        ? Array.get(ordered, result.opIndex)
        : Option.none(),
    ),
  };
});

const gateSource = Effect.fn("stories.regate.gateSource")(function* ({
  storyId,
  requestKey,
  source,
  blockIds,
  blocks,
  outermost,
}: GateSourceOptions) {
  const outerOf = (blockId: string) =>
    Option.filter(HashMap.get(outermost, blockId), (outerId) => outerId !== blockId);

  const first = yield* sendGates({
    storyId,
    requestKey,
    step: "gate",
    gate: source.gate,
    blockIds,
  });
  const second = yield* sendGates({
    storyId,
    requestKey,
    step: "outer",
    gate: source.gate,
    blockIds: Array.filterMap(first.rejected, outerOf),
  });

  const outerRejected = HashSet.fromIterable(second.rejected);
  const unresolved = Array.filter(first.rejected, (blockId) =>
    Option.match(outerOf(blockId), {
      onNone: () => true,
      onSome: (outerId) => HashSet.has(outerRejected, outerId),
    }),
  );
  const purged = yield* Effect.if(Array.isNonEmptyReadonlyArray(unresolved), {
    onTrue: () =>
      purgeUnhideable({
        storyId,
        writeId: regateWriteId({
          storyId,
          requestKey,
          step: "purge",
          gate: source.gate,
          blockIds: unresolved,
        }),
        blockIds: unresolved,
        citations: source.citations,
        blocks,
        outermost,
      }),
    onFalse: () => Effect.succeed(false),
  });

  return {
    sourceKey: source.sourceKey,
    gate: source.gate,
    gated: first.gated + second.gated,
    purged,
    rejected: Array.isNonEmptyReadonlyArray(unresolved) && !purged,
  };
});

const failedRegate = ({ _tag, storyId }: { readonly _tag: string; readonly storyId: string }) =>
  Effect.as(
    Effect.logWarning("Couldn't narrow one story's text; the regate retries it", {
      storyId,
      error: _tag,
    }),
    StoryDocRegate.Failed({ storyId, reason: _tag }),
  );

export const regateStoryDoc = Effect.fn("stories.regate.doc")(
  function* ({ organizationId, storyId, requestKey, sources }: RegateStoryDocOptions) {
    const collab = yield* StoryCollabClient;

    const core = yield* collab.read({ storyId, request: { gates: null } });
    const gates = HashMap.fromIterable(
      Array.map(core.blocks, ({ blockId, gate }) => [blockId, gate] as const),
    );
    const present = Array.map(sources, (source) => ({
      source,
      blocks: Array.filterMap(source.blockIds, (blockId) =>
        Option.map(HashMap.get(gates, blockId), (gate) => ({ blockId, gate })),
      ),
    }));
    const safe = yield* safeGates({
      organizationId,
      checks: Array.flatMap(present, ({ source, blocks }) =>
        Array.filterMap(blocks, ({ gate }) =>
          heldCheck({ held: gate, gate: source.gate, target: source.target }),
        ),
      ),
    });
    const outermost = outermostBlocks(core.doc);

    const written = yield* Effect.forEach(present, ({ source, blocks }) =>
      gateSource({
        storyId,
        requestKey,
        source,
        blockIds: Array.filterMap(blocks, ({ blockId, gate }) =>
          Option.liftPredicate(blockId, () =>
            needsNarrowing({ held: gate, gate: source.gate, target: source.target, safe }),
          ),
        ),
        blocks: core.blocks,
        outermost,
      }),
    );
    const gatedBlocks = Number.sumAll(Array.map(written, ({ gated }) => gated));
    const rejected = Array.filterMap(written, ({ sourceKey, gate, rejected: refused }) =>
      Option.liftPredicate({ sourceKey, gate }, () => refused),
    );
    const purged = Array.some(written, (each) => each.purged);

    const current = yield* Effect.if(gatedBlocks > 0 || purged, {
      onTrue: () => collab.read({ storyId, request: { gates: null } }),
      onFalse: () => Effect.succeed(core),
    });
    const reconciled = yield* reconcileStoryReactions({
      organizationId,
      storyId,
      blocks: current.blocks,
    });
    const reactionsChanged =
      reconciled.reactionsNarrowed + reconciled.reactionsDeleted + reconciled.runAnchorsCleared;

    yield* Effect.annotateCurrentSpan({
      "story.id": storyId,
      "stories.regate.sources": sources.length,
      "stories.regate.gated_blocks": gatedBlocks,
      "stories.regate.rejected_sources": rejected.length,
      "stories.regate.purged": purged,
    });

    return StoryDocRegate.Written({ storyId, gatedBlocks, rejected, purged, reactionsChanged });
  },
  Effect.catchTags({
    StoryCollabNotFoundError: ({ storyId }) => Effect.succeed(StoryDocRegate.Missing({ storyId })),
    StoryCollabUnavailableError: failedRegate,
    StoryCollabRejectedError: failedRegate,
    StoryCollabDecodeError: failedRegate,
    StoryCollabNotConfiguredError: failedRegate,
  }),
);
