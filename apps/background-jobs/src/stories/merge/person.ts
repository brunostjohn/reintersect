import type { StoryGate } from "@reintersect/effect/schema";
import type { StoryWriteRequest } from "@reintersect/story-doc";
import type { MergeStoriesOptions, PersonMergeWriteIdOptions } from "./types.ts";
import { type Prisma, PrismaService } from "@reintersect/database";
import { Array, Effect, Option } from "effect";
import { personMergeGate } from "#stories/access/merge";
import { audienceOf } from "#stories/assign/candidates";
import { StoryCollabClient } from "#stories/collab/client";
import { StoryScheduling } from "#stories/scheduling";
import { requestStorySearchSyncQuietly } from "#stories/searchSync";
import { resolveMergeChain } from "./chain.ts";
import { commitMerge, mergeBlock } from "./commit.ts";
import { revertPersonMerge } from "./revert.ts";
import { MergeCommit, StoryMergeOutcome, type StoryMergeRevertReason } from "./types.ts";

const MERGE_STORY_SELECT = {
  id: true,
  mergedIntoStoryId: true,
  audienceKind: true,
  audienceTeamId: true,
  audiencePairAId: true,
  audiencePairBId: true,
  audienceAgentConversationId: true,
  audienceMemberId: true,
} satisfies Prisma.StorySelect;

interface PersonMergeRequestOptions extends MergeStoriesOptions {
  readonly gate: StoryGate | null;
  readonly requestId: Option.Option<string>;
}

export const personMergeWriteId = ({
  storyId,
  intoStoryId,
  requestId,
}: PersonMergeWriteIdOptions) =>
  Option.match(requestId, {
    onNone: () => `merge:${storyId}:${intoStoryId}`,
    onSome: (id) => `merge:${storyId}:${intoStoryId}:${id}`,
  });

const mergeRequestId = Effect.fn("stories.merge.person.requestId")(function* ({
  storyId,
  intoStoryId,
  requestedByMemberId,
}: MergeStoriesOptions) {
  const db = yield* PrismaService;

  const steer = yield* db.storySteer.findFirst({
    where: { storyId, kind: "merge", relatedStoryId: intoStoryId, memberId: requestedByMemberId },
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    select: { id: true },
  });

  return Option.map(Option.fromNullable(steer), ({ id }) => id);
});

const personMergeRequest = ({
  storyId,
  intoStoryId,
  requestedByMemberId,
  gate,
  requestId,
}: PersonMergeRequestOptions): StoryWriteRequest => ({
  origin: {
    kind: "agent",
    writeId: personMergeWriteId({ storyId, intoStoryId, requestId }),
    passGate: gate,
    revisionId: null,
    steerId: null,
    requestedByMemberId,
  },
  ops: [{ _tag: "absorbStory", fromStoryId: storyId, gate }],
  durability: "persisted",
});

const revertReasonOf = (outcome: StoryMergeOutcome) =>
  StoryMergeOutcome.$match(outcome, {
    Merged: () => Option.none<StoryMergeRevertReason>(),
    Rejected: ({ reason }) => Option.some<StoryMergeRevertReason>(reason),
    Skipped: ({ reason }) =>
      reason === "narrowerTarget" || reason === "missing"
        ? Option.some<StoryMergeRevertReason>(reason)
        : Option.none<StoryMergeRevertReason>(),
  });

const absorbIntoChain = Effect.fn("stories.merge.person.absorb")(function* (
  options: MergeStoriesOptions,
) {
  const collab = yield* StoryCollabClient;
  const db = yield* PrismaService;
  const scheduling = yield* StoryScheduling;

  const { organizationId, storyId, intoStoryId } = options;

  if (storyId === intoStoryId) return StoryMergeOutcome.Skipped({ reason: "sameStory" });

  const chain = yield* resolveMergeChain({ organizationId, storyId, intoStoryId });

  if (Option.isNone(chain)) return StoryMergeOutcome.Skipped({ reason: "missing" });

  const liveEnd = Array.lastNonEmpty(chain.value);
  const rows = yield* db.story.findMany({
    where: { organizationId, id: { in: [storyId, liveEnd] } },
    select: MERGE_STORY_SELECT,
  });
  const rowOf = (id: string) => Array.findFirst(rows, (row) => row.id === id);
  const source = rowOf(storyId);
  const blocked = mergeBlock(source, chain.value);

  yield* Effect.annotateCurrentSpan("stories.merge.live_end", liveEnd);

  if (Option.isSome(blocked)) return StoryMergeOutcome.Skipped({ reason: blocked.value });

  const audiences = Option.all({
    source: Option.flatMap(source, audienceOf),
    target: Option.flatMap(rowOf(liveEnd), audienceOf),
  });
  const gate = Option.flatMap(audiences, personMergeGate);

  if (Option.isNone(audiences)) return StoryMergeOutcome.Skipped({ reason: "missing" });
  if (Option.isNone(gate)) return StoryMergeOutcome.Skipped({ reason: "narrowerTarget" });

  const requestId = yield* mergeRequestId(options);
  const { results } = yield* collab.write({
    storyId: liveEnd,
    request: personMergeRequest({
      ...options,
      intoStoryId: liveEnd,
      gate: gate.value,
      requestId,
    }),
  });
  const absorbed = Array.head(results);

  if (Option.isNone(absorbed)) return StoryMergeOutcome.Skipped({ reason: "noResult" });
  if (absorbed.value._tag === "rejected")
    return StoryMergeOutcome.Rejected({ reason: absorbed.value.reason });

  const committed = yield* commitMerge({
    organizationId,
    storyId,
    chain: chain.value,
    gate: gate.value,
  });

  yield* requestStorySearchSyncQuietly([storyId]).pipe(
    Effect.when(() => MergeCommit.$is("Committed")(committed)),
  );
  yield* scheduling
    .markStoryDirty({ storyId: liveEnd, urgency: "urgent" })
    .pipe(
      Effect.catchAll(() =>
        Effect.logWarning("Couldn't queue a rewrite for a merged story", { storyId: liveEnd }),
      ),
    );

  return MergeCommit.$match(committed, {
    Committed: ({ sources, steers }) => StoryMergeOutcome.Merged({ sources, steers }),
    Blocked: ({ reason }) => StoryMergeOutcome.Skipped({ reason }),
  });
});

export const runPersonMerge = Effect.fn("stories.merge.person")(function* (
  options: MergeStoriesOptions,
) {
  const { organizationId, storyId, intoStoryId } = options;

  yield* Effect.annotateCurrentSpan({
    "stories.story.id": storyId,
    "stories.merge.target": intoStoryId,
  });

  const outcome = yield* absorbIntoChain(options);

  yield* Option.match(revertReasonOf(outcome), {
    onNone: () => Effect.void,
    onSome: (reason) => revertPersonMerge({ organizationId, storyId, intoStoryId, reason }),
  });

  return outcome;
});
