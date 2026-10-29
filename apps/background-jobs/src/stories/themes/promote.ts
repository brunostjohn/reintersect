import type { StoryOpResult, StoryWriteRequest } from "@reintersect/story-doc";
import type { PromoteStoryOptions } from "./types.ts";
import { PrismaService } from "@reintersect/database";
import { StoryAudience, type StoryGate } from "@reintersect/effect/schema";
import { Array, Duration, Effect, Either, Option, Predicate, pipe, Schedule } from "effect";
import { StoryCollabClient } from "#stories/collab/client";
import { commitMerge, mergeBlock } from "#stories/merge/commit";
import { MergeCommit } from "#stories/merge/types";
import { PromotionOutcome } from "./types.ts";

const PROMOTION_ATTEMPTS = 5;

const PROMOTION_RETRY = Schedule.exponential(Duration.seconds(2)).pipe(
  Schedule.jittered,
  Schedule.intersect(Schedule.recurs(PROMOTION_ATTEMPTS - 1)),
);

interface PromotionRequestOptions extends Omit<PromoteStoryOptions, "organizationId"> {
  readonly gate: StoryGate;
}

interface SettleUnknownAbsorbOptions {
  readonly storyId: string;
  readonly targetStoryId: string;
  readonly writeId: string;
  readonly compactedBefore: number;
}

export const promotionWriteId = (storyId: string, targetStoryId: string) =>
  `promote:${storyId}:${targetStoryId}`;

export const promotionGate = ({ story, target }: Omit<PromoteStoryOptions, "organizationId">) =>
  pipe(
    Option.liftPredicate(story.audience, StoryAudience.$is("Gated")),
    Option.filter(() => StoryAudience.$is("Workspace")(target.audience)),
    Option.map(({ gate }) => gate),
  );

const absorbRequest = ({ story, target, gate }: PromotionRequestOptions): StoryWriteRequest => ({
  origin: {
    kind: "agent",
    writeId: promotionWriteId(story.storyId, target.storyId),
    passGate: gate,
    revisionId: null,
    steerId: null,
    requestedByMemberId: null,
  },
  ops: [{ _tag: "absorbStory", fromStoryId: story.storyId, gate }],
  durability: "persisted",
});

type AbsorbVerdict = Either.Either<"applied", PromotionOutcome>;

const ABSORB_APPLIED: AbsorbVerdict = Either.right("applied");

const COLLAB_UNAVAILABLE: AbsorbVerdict = Either.left(
  PromotionOutcome.Skipped({ reason: "unavailable" }),
);

const absorbVerdict = (result: Option.Option<StoryOpResult>) =>
  Option.match(result, {
    onNone: (): AbsorbVerdict => Either.left(PromotionOutcome.Skipped({ reason: "noResult" })),
    onSome: (op): AbsorbVerdict =>
      op._tag === "applied"
        ? ABSORB_APPLIED
        : Either.left(PromotionOutcome.Rejected({ reason: op.reason })),
  });

const compactedThrough = Effect.fn("stories.themes.promote.compactedThrough")(function* (
  storyId: string,
) {
  const db = yield* PrismaService;

  const doc = yield* db.storyDoc.findUnique({ where: { storyId }, select: { snapshotSeq: true } });

  return Option.match(Option.fromNullable(doc), {
    onNone: () => 0,
    onSome: ({ snapshotSeq }) => snapshotSeq,
  });
});

const settleUnknownAbsorb = Effect.fn("stories.themes.promote.settleUnknown")(function* ({
  storyId,
  targetStoryId,
  writeId,
  compactedBefore,
}: SettleUnknownAbsorbOptions) {
  const db = yield* PrismaService;

  const persisted = yield* db.storyDocUpdate.count({
    where: { storyId: targetStoryId, agentWriteIds: { has: writeId } },
  });

  if (persisted > 0) return ABSORB_APPLIED;

  const compactedNow = yield* compactedThrough(targetStoryId);

  if (compactedNow !== compactedBefore) {
    yield* Effect.logError(
      "Couldn't tell whether a private story reached its workspace story; leaving it retired",
      { storyId, targetStoryId },
    );

    return COLLAB_UNAVAILABLE;
  }

  const restored = yield* db.storyDoc.updateMany({
    where: { storyId, absorbedIntoStoryId: targetStoryId },
    data: { absorbedIntoStoryId: null },
  });

  yield* Effect.annotateCurrentSpan("stories.promote.restored", restored.count > 0);

  return COLLAB_UNAVAILABLE;
});

export const promoteStory = Effect.fn("stories.themes.promote")(function* (
  options: PromoteStoryOptions,
) {
  const collab = yield* StoryCollabClient;
  const db = yield* PrismaService;

  const { organizationId, story, target } = options;

  yield* Effect.annotateCurrentSpan({
    "stories.story.id": story.storyId,
    "stories.promote.target": target.storyId,
  });

  const gate = promotionGate(options);

  if (Option.isNone(gate)) return PromotionOutcome.Skipped({ reason: "notNarrower" });

  const current = yield* db.story.findFirst({
    where: { id: story.storyId, organizationId },
    select: { mergedIntoStoryId: true },
  });
  const blocked = mergeBlock(Option.fromNullable(current), []);

  if (Option.isSome(blocked)) return PromotionOutcome.Skipped({ reason: blocked.value });

  const request = absorbRequest({ story, target, gate: gate.value });
  const compactedBefore = yield* compactedThrough(target.storyId);

  const failed = (reason: string) =>
    Effect.logWarning("Couldn't move a private story into its workspace story", {
      storyId: story.storyId,
      targetStoryId: target.storyId,
      reason,
    });
  const unavailable = (reason: string) => Effect.as(failed(reason), COLLAB_UNAVAILABLE);
  const unconfirmed = (reason: string) =>
    failed(reason).pipe(
      Effect.zipRight(
        settleUnknownAbsorb({
          storyId: story.storyId,
          targetStoryId: target.storyId,
          writeId: request.origin.writeId,
          compactedBefore,
        }),
      ),
    );

  const absorbed = yield* collab.write({ storyId: target.storyId, request }).pipe(
    Effect.retry({
      schedule: PROMOTION_RETRY,
      while: Predicate.isTagged("StoryCollabUnavailableError"),
    }),
    Effect.map(({ results }) => absorbVerdict(Array.head(results))),
    Effect.catchTags({
      StoryCollabUnavailableError: ({ _tag }) => unconfirmed(_tag),
      StoryCollabDecodeError: ({ _tag }) => unconfirmed(_tag),
      StoryCollabNotFoundError: ({ _tag }) => unavailable(_tag),
      StoryCollabRejectedError: ({ _tag }) => unavailable(_tag),
      StoryCollabNotConfiguredError: ({ _tag }) => unavailable(_tag),
    }),
  );

  return yield* Either.match(absorbed, {
    onLeft: Effect.succeed,
    onRight: () =>
      Effect.map(
        commitMerge({
          organizationId,
          storyId: story.storyId,
          chain: [target.storyId],
          gate: gate.value,
        }),
        (committed) =>
          MergeCommit.$match(committed, {
            Committed: ({ sources, steers }) =>
              PromotionOutcome.Promoted({ storyId: target.storyId, sources, steers }),
            Blocked: ({ reason }) => PromotionOutcome.Skipped({ reason }),
          }),
      ),
  });
});
