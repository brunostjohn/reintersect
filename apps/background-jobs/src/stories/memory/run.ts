import type { Cause } from "effect";
import type { RecordStoryMemoryInput } from "./types.ts";
import { Array, Effect, Option } from "effect";
import { logMemoryOff, memoryEnabled } from "#memory/flag";
import { storiesJobsEnabled } from "#stories/config";
import { loadEditedStory } from "#stories/edits/story";
import { blockEditMemories, NO_BLOCK_HISTORY } from "./block.ts";
import { storyFactKey } from "./keys.ts";
import { storyMemoryPlacement } from "./scope.ts";
import { loadAuthorUserId, loadStoryMemorySteer, steerGateOf } from "./steer.ts";
import { editEmptiesBlock, steerFactText } from "./text.ts";
import { StoryMemoryPlacement } from "./types.ts";
import { retireBlockMemories, writeStoryMemory } from "./write.ts";

const skipped = (reason: string) => ({ status: "skipped" as const, reason });

export const recordStoryMemory = Effect.fn("stories.memory.record")(function* (
  request: RecordStoryMemoryInput,
) {
  yield* Effect.annotateCurrentSpan("story.steer_id", request.steerId);

  const found = yield* loadStoryMemorySteer(request.steerId);

  if (Option.isNone(found)) return skipped("steer_missing");

  const steer = found.value;
  const story = yield* loadEditedStory(steer.storyId);

  if (Option.isNone(story)) return skipped("story_missing");

  const { organizationId, title } = story.value.row;
  const given = Option.fromNullable(request.text);
  const fact = steerFactText({ steer, title, given });
  const steerGate = steerGateOf(steer.gateKey);
  const tracksBlock = steer.kind === "edit" && Option.isNone(given);
  const emptied = tracksBlock && editEmptiesBlock(steer);

  yield* Effect.annotateCurrentSpan({
    "story.id": steer.storyId,
    "story.steer.kind": steer.kind,
    "story.memory.distilled": Option.isSome(given),
  });

  if (Option.isNone(fact) && !emptied) return skipped("no_fact");
  if (Option.isNone(steerGate)) return skipped("unknown_gate");

  const userId = yield* loadAuthorUserId(steer.memberId);
  const enabled = yield* memoryEnabled({ organizationId, userId });

  if (!enabled) {
    yield* logMemoryOff({ job: "record-story-memory", organizationId });

    return skipped("feature_disabled");
  }

  const history = yield* Effect.if(tracksBlock, {
    onTrue: () => blockEditMemories({ organizationId, steer }),
    onFalse: () => Effect.succeed(NO_BLOCK_HISTORY),
  });

  if (history.blockedByNewer) return skipped("newer_edit");

  const olderIds = Array.map(history.older, ({ id }) => id);

  if (Option.isNone(fact)) {
    const retired = yield* retireBlockMemories({
      organizationId,
      storyId: steer.storyId,
      memoryIds: olderIds,
    });

    return { status: "retired" as const, retired };
  }

  const placement = yield* storyMemoryPlacement({
    organizationId,
    audience: story.value.audience,
    steerGate: steerGate.value,
  });

  if (StoryMemoryPlacement.$is("Skipped")(placement)) {
    yield* retireBlockMemories({ organizationId, storyId: steer.storyId, memoryIds: olderIds });

    return skipped(placement.reason);
  }

  return yield* writeStoryMemory({
    organizationId,
    steer,
    scope: placement.scope,
    text: fact.value,
    factKey: storyFactKey(request),
    gate: steerGate.value,
    older: history.older,
  });
});

export const runStoryMemoryJob = Effect.fn("stories.memory.job")(function* (
  payload: RecordStoryMemoryInput,
) {
  const enabled = yield* storiesJobsEnabled;

  if (!enabled) {
    return yield* Effect.logInfo("Stories jobs are off; skipped a story memory", {
      steerId: payload.steerId,
    });
  }

  const outcome = yield* recordStoryMemory(payload);

  yield* Effect.annotateCurrentSpan("story.memory.status", outcome.status);
});

export const logStoryMemoryFailure = (
  { steerId }: RecordStoryMemoryInput,
  cause: Cause.Cause<unknown>,
) => Effect.logError("Couldn't record a story correction as a memory", { steerId, cause });
