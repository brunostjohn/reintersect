import type { StoryGuidanceDistill } from "./schema.ts";
import type { DistillStory, GuidanceBackoff, GuidanceGate, GuidanceTally } from "./types.ts";
import { StoryAudience } from "@reintersect/effect/schema";
import { gateColumns } from "@reintersect/zero/helpers";
import { Array, Clock, Effect, Option } from "effect";
import { readersOfGates } from "#stories/access/readers";
import { requestStoryMemory } from "#stories/edits/hooks";
import { addCostUsd } from "#stories/model/cost";
import { runStoryTask } from "#stories/task/run";
import { readerKeysOf } from "#stories/write/passes";
import { readerSetLead } from "#stories/write/simulate";
import { backOffGuidance, clearGuidanceBackoff, loadGuidanceBackoff } from "./backoff.ts";
import { storyHasDiscordContent } from "./discord.ts";
import { guidanceProblems } from "./guidanceChecks.ts";
import { loadGuidanceGates } from "./guidanceLoad.ts";
import { planGuidance } from "./guidanceRules.ts";
import {
  answerForPlace,
  type GuidancePlace,
  groupGuidanceGates,
  guidancePlaces,
  placeOfKeys,
} from "./guidanceSets.ts";
import { writeGuidancePlan } from "./guidanceWrite.ts";
import { lineMemoryChanges, retireLineMemories } from "./memories.ts";
import { STORY_DISTILL_PROMPT_VERSION, STORY_GUIDANCE_DISTILL_INSTRUCTIONS } from "./prompt.ts";
import { guidancePlacesUser } from "./render.ts";
import { StoryGuidanceDistillSchema } from "./schema.ts";

export const NO_GUIDANCE_CHANGE: GuidanceTally = {
  added: 0,
  updated: 0,
  retired: 0,
  steersDistilled: 0,
  costUsd: null,
};

const addTallies = (total: GuidanceTally, tally: GuidanceTally) => ({
  added: total.added + tally.added,
  updated: total.updated + tally.updated,
  retired: total.retired + tally.retired,
  steersDistilled: total.steersDistilled + tally.steersDistilled,
  costUsd: Option.getOrNull(
    addCostUsd(Option.fromNullable(total.costUsd), Option.fromNullable(tally.costUsd)),
  ),
});

interface SkipGateOptions {
  readonly story: DistillStory;
  readonly guidance: Pick<GuidanceGate, "gate" | "steers">;
  readonly reason: string;
}

const skipGate = ({ story, guidance, reason }: SkipGateOptions) =>
  Effect.as(
    Effect.logWarning("Left story steers undistilled for the next run", {
      storyId: story.storyId,
      gateKind: gateColumns(guidance.gate).gateKind,
      steers: guidance.steers.length,
      reason,
    }),
    NO_GUIDANCE_CHANGE,
  );

const setLead = (set: Array.NonEmptyReadonlyArray<GuidanceGate>) =>
  Array.match(
    Array.filterMap(set, ({ gate }) => Option.fromNullable(gate)),
    {
      onEmpty: () => null,
      onNonEmpty: (gates) => readerSetLead(gates),
    },
  );

interface WritePlaceOptions {
  readonly story: DistillStory;
  readonly place: GuidancePlace;
  readonly answer: StoryGuidanceDistill;
}

const writePlace = Effect.fn("stories.distill.guidancePlace")(function* ({
  story,
  place,
  answer,
}: WritePlaceOptions) {
  const { gate, lines, steers } = place;

  const plan = planGuidance({ lines, steers }, answerForPlace(answer, place));
  const written = yield* writeGuidancePlan({ story, gate, plan, steers });
  const memories = lineMemoryChanges({ lines, plan, written });

  const retracted = yield* retireLineMemories({ story, steerIds: memories.retractSteerIds });

  yield* Effect.forEach(memories.requests, (fact) => requestStoryMemory(fact), {
    discard: true,
  });
  yield* Effect.annotateCurrentSpan({
    "stories.distill.memories_requested": memories.requests.length,
    "stories.distill.memories_retracted": retracted,
  });

  return {
    added: written.added,
    updated: written.updatedIds.length,
    retired: written.retiredIds.length,
    steersDistilled: written.steersDistilled,
    costUsd: null,
  } satisfies GuidanceTally;
});

export interface DistillGuidanceSetOptions {
  readonly story: DistillStory;
  readonly set: Array.NonEmptyReadonlyArray<GuidanceGate>;
  readonly discordContent: boolean;
}

export const distillGuidanceSet = Effect.fn("stories.distill.guidanceSet")(function* ({
  story,
  set,
  discordContent,
}: DistillGuidanceSetOptions) {
  const places = guidancePlaces(set);
  const lines = Array.flatMap(places, (place) => place.lines);
  const steers = Array.flatMap(places, (place) => place.steers);
  const gated =
    Array.some(set, ({ gate }) => gate !== null) || StoryAudience.$is("Gated")(story.audience);

  const result = yield* runStoryTask({
    task: "distill",
    organizationId: story.organizationId,
    storyId: story.storyId,
    schema: StoryGuidanceDistillSchema,
    prompt: {
      instructions: STORY_GUIDANCE_DISTILL_INSTRUCTIONS,
      user: guidancePlacesUser({ title: story.title, places }),
    },
    problems: guidanceProblems({ lines, steers, placeOf: placeOfKeys(places) }),
    promptVersion: STORY_DISTILL_PROMPT_VERSION,
    privacy: gated || discordContent,
  });

  const tallies = yield* Effect.forEach(places, (place) =>
    writePlace({ story, place, answer: result.value }).pipe(
      Effect.catchTag("StoryDistillConflictError", () =>
        skipGate({ story, guidance: place, reason: "conflict" }),
      ),
    ),
  );

  return { ...Array.reduce(tallies, NO_GUIDANCE_CHANGE, addTallies), costUsd: result.costUsd };
});

const backoffUnavailable =
  (storyId: string) =>
  ({ _tag }: { readonly _tag: string }) =>
    Effect.logWarning("Couldn't reach the story guidance backoff", { storyId, error: _tag });

const distillSetOrBackOff = Effect.fn("stories.distill.guidanceSetOrBackOff")(function* (
  options: DistillGuidanceSetOptions,
) {
  const { story, set } = options;
  const lead = setLead(set);
  const guidance = { gate: lead, steers: Array.flatMap(set, ({ steers }) => steers) };
  const key = { storyId: story.storyId, gateKey: gateColumns(lead).gateKey };
  const unavailable = backoffUnavailable(story.storyId);
  const nowMs = yield* Clock.currentTimeMillis;

  const previous = yield* loadGuidanceBackoff(key).pipe(
    Effect.catchTag("RedisError", (error) =>
      Effect.as(unavailable(error), Option.none<GuidanceBackoff>()),
    ),
  );

  if (Option.exists(previous, ({ retryAt }) => retryAt > nowMs)) {
    return yield* skipGate({ story, guidance, reason: "backoff" });
  }

  return yield* distillGuidanceSet(options).pipe(
    Effect.tap(() =>
      clearGuidanceBackoff(key).pipe(
        Effect.catchTag("RedisError", unavailable),
        Effect.when(() => Option.isSome(previous)),
      ),
    ),
    Effect.catchTags({
      StoryTaskFailedError: (error) =>
        error.reason === "unavailable"
          ? Effect.fail(error)
          : backOffGuidance({ key, previous }).pipe(
              Effect.asVoid,
              Effect.catchTag("RedisError", unavailable),
              Effect.zipRight(skipGate({ story, guidance, reason: error.reason })),
            ),
    }),
  );
});

export const distillGuidance = Effect.fn("stories.distill.guidance")(function* (
  story: DistillStory,
) {
  const gates = yield* loadGuidanceGates(story);

  if (!Array.isNonEmptyReadonlyArray(gates)) return NO_GUIDANCE_CHANGE;

  const readers = yield* readersOfGates({
    organizationId: story.organizationId,
    gates: Array.filterMap(gates, ({ gate }) => Option.fromNullable(gate)),
  });
  const discordContent = yield* storyHasDiscordContent(story);
  const sets = groupGuidanceGates({
    gates,
    readerKeys: readerKeysOf(readers),
  });
  const tallies = yield* Effect.forEach(sets, (set) =>
    distillSetOrBackOff({ story, set, discordContent }),
  );

  return Array.reduce(tallies, NO_GUIDANCE_CHANGE, addTallies);
});
