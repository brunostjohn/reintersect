import type { StoryGate } from "@reintersect/effect/schema";
import type { StoryReadResult } from "@reintersect/story-doc";
import type { StoryPassageAnchor } from "@reintersect/tiptap/isomorphic/story/attrs";
import type { Schema as ProseMirrorSchema } from "@tiptap/pm/model";
import type { ReadStoryCommand } from "#collab/ownership/ownerRpc";
import type { ResolvedStoryPassage } from "#mutations/server/stories/types";
import {
  canonicalStoryPassage,
  storyBlocksById,
  storyPassageAnchor,
  storyPassageText,
} from "@reintersect/tiptap/isomorphic";
import {
  Array,
  Duration,
  Effect,
  Either,
  HashMap,
  Layer,
  Option,
  Order,
  Predicate,
  Schedule,
} from "effect";
import { StoryCollabSchema } from "#collab/owner/schema";
import { StoryLease } from "#collab/ownership/lease";
import { ReadStoryRpc } from "#collab/ownership/ownerRpc";
import { ReplicaIdentity } from "#collab/ownership/replica";
import { ReplicaRpc } from "#collab/ownership/rpc";
import { StoryOwnerUnavailableError } from "#collab/types";
import { StoryPassages, StoryPassagesUnavailableError } from "#mutations/server/stories/passages";

export const STORY_PASSAGE_READ_TIMEOUT = Duration.seconds(2);

const READ_CORE: ReadStoryCommand = { _tag: "ReadStory", request: { gates: null } };

const READ_UNGATED: ReadStoryCommand = { _tag: "ReadStory", request: { gates: [] } };

const OWNER_HANDOFF_RETRY = Schedule.spaced(Duration.millis(100)).pipe(
  Schedule.jittered,
  Schedule.intersect(Schedule.recurs(1)),
);

interface ResolvePassageOptions {
  readonly schema: ProseMirrorSchema;
  readonly read: StoryReadResult;
  readonly anchor: StoryPassageAnchor;
}

const passageGate = (section: StoryGate | null, run: StoryGate | null) =>
  Option.liftPredicate(section ?? run, () => section === null || run === null || section === run);

const replicaOf = (replicaKey: string) => replicaKey.slice(0, replicaKey.lastIndexOf(":"));

const resolveStoryPassage = ({ schema, read, anchor }: ResolvePassageOptions) =>
  Option.gen(function* () {
    const doc = yield* Either.getRight(Either.try(() => schema.nodeFromJSON(read.doc)));
    const { node } = yield* HashMap.get(storyBlocksById(doc), anchor.blockId);
    const block = yield* Array.findFirst(read.blocks, ({ blockId }) => blockId === anchor.blockId);

    const text = storyPassageText(node);
    const { range, run } = yield* canonicalStoryPassage(text, anchor);
    const gate = yield* passageGate(block.gate, run.gate);

    return {
      anchor: storyPassageAnchor({ blockId: anchor.blockId, text: text.text, run, range }),
      gate,
    } satisfies ResolvedStoryPassage;
  });

export const StoryPassagesLive = Layer.effect(
  StoryPassages,
  Effect.gen(function* () {
    const rpc = yield* ReplicaRpc;
    const lease = yield* StoryLease;
    const { replicaKey } = yield* ReplicaIdentity;
    const { schema } = yield* StoryCollabSchema;

    const acquiringReplica = Effect.fn("stories.passages.acquiringReplica")(function* (
      storyId: string,
    ) {
      const serving = Array.sort(yield* rpc.servingReplicas, Order.string);
      const sameReplica = Array.filter(serving, (key) => replicaOf(key) === replicaOf(replicaKey));

      return yield* Option.match(Array.head(Array.appendAll(sameReplica, serving)), {
        onNone: () =>
          Effect.fail(new StoryOwnerUnavailableError({ storyId, reason: "unreachable" })),
        onSome: Effect.succeed,
      });
    });

    const readStory = Effect.fn("stories.passages.readStory")(
      function* (storyId: string, command: ReadStoryCommand) {
        const holder = yield* lease.holder(storyId);
        const to = yield* Option.match(holder, {
          onNone: () => acquiringReplica(storyId),
          onSome: Effect.succeed,
        });

        yield* Effect.annotateCurrentSpan({
          storyId,
          "story.passages.owner": Option.isSome(holder),
        });

        return yield* rpc.call({
          definition: ReadStoryRpc,
          storyId,
          to,
          payload: { storyId, command },
          timeout: STORY_PASSAGE_READ_TIMEOUT,
        });
      },
      (effect, storyId) =>
        effect.pipe(
          Effect.retry({
            schedule: OWNER_HANDOFF_RETRY,
            while: Predicate.isTagged("StoryNotOwnerError"),
          }),
          Effect.asSome,
          Effect.timeoutFail({
            duration: STORY_PASSAGE_READ_TIMEOUT,
            onTimeout: () => new StoryOwnerUnavailableError({ storyId, reason: "timeout" }),
          }),
          Effect.catchTag("StoryNotFoundError", () =>
            Effect.succeed(Option.none<StoryReadResult>()),
          ),
          Effect.tapError((error) =>
            Effect.annotateCurrentSpan("story.passages.cause", error._tag),
          ),
          Effect.mapError(
            () =>
              new StoryPassagesUnavailableError({
                storyId,
                message: "Story passages are unavailable",
              }),
          ),
        ),
    );

    const readCore = (storyId: string) => readStory(storyId, READ_CORE);

    return StoryPassages.of({
      blockGate: ({ storyId, blockId }) =>
        readCore(storyId).pipe(
          Effect.map(
            Option.flatMap(({ blocks }) =>
              Option.map(
                Array.findFirst(blocks, (block) => block.blockId === blockId),
                ({ gate }) => gate,
              ),
            ),
          ),
        ),
      passage: ({ storyId, anchor }) =>
        readCore(storyId).pipe(
          Effect.map(Option.flatMap((read) => resolveStoryPassage({ schema, read, anchor }))),
        ),
      ungatedStory: (storyId) => readStory(storyId, READ_UNGATED),
    });
  }),
);
