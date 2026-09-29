import { BackgroundJobs } from "@reintersect/background-jobs";
import { TransactionService } from "@reintersect/effect/clientServices";
import { AnalyticsService } from "@reintersect/effect/services";
import { defer } from "@reintersect/effect/utils";
import { builder } from "@reintersect/zero";
import {
  findLockedPoll,
  PollDeadlineArgsSchema,
  PollIdArgsSchema,
  PollResponseArgsSchema,
  pollClientMutators,
} from "@reintersect/zero/mutations";
import { Array, Clock, Effect } from "effect";
import { defineServerEffectMutator } from "#zero/effect/server";

export const pollServerMutators = {
  setResponse: defineServerEffectMutator(
    PollResponseArgsSchema,
    Effect.fn("poll.setResponse.server")(function* ({ args: { pollId, optionIds }, ctx }) {
      const tx = yield* TransactionService;
      const analytics = yield* AnalyticsService;

      const { post } = yield* findLockedPoll(pollId, ctx);
      const previous = yield* tx.run(
        builder.pollVote.where("pollId", "=", pollId).where("memberId", "=", ctx.memberId),
      );
      yield* pollClientMutators.setResponse.effect({ args: { pollId, optionIds }, ctx });
      yield* analytics
        .sessionFromCtx(ctx, { circleId: post.teamId })
        .capture("poll_response_changed", {
          poll_id: pollId,
          conversation_id: post.id,
          selected_count: optionIds.length,
          previous_selected_count: previous.length,
        })
        .pipe(
          defer,
          Effect.when(
            () =>
              previous.length !== optionIds.length ||
              previous.some((vote) => !optionIds.includes(vote.optionId)),
          ),
        );
    }),
  ),
  setDeadline: defineServerEffectMutator(
    PollDeadlineArgsSchema,
    Effect.fn("poll.setDeadline.server")(function* ({ args: { pollId, closesAt }, ctx }) {
      const analytics = yield* AnalyticsService;

      const { poll, post } = yield* findLockedPoll(pollId, ctx);
      yield* pollClientMutators.setDeadline.effect({ args: { pollId, closesAt }, ctx });
      yield* analytics
        .sessionFromCtx(ctx, { circleId: post.teamId })
        .capture("poll_deadline_changed", {
          poll_id: pollId,
          conversation_id: post.id,
          has_deadline: closesAt !== null,
        })
        .pipe(
          defer,
          Effect.when(() => poll.closesAt !== closesAt),
        );
    }),
  ),
  close: defineServerEffectMutator(
    PollIdArgsSchema,
    Effect.fn("poll.close.server")(function* ({ args: { pollId }, ctx }) {
      const tx = yield* TransactionService;
      const analytics = yield* AnalyticsService;
      const backgroundJobs = yield* BackgroundJobs;

      const { poll, post } = yield* findLockedPoll(pollId, ctx);
      yield* pollClientMutators.close.effect({ args: { pollId }, ctx });
      const votes = yield* tx.run(builder.pollVote.where("pollId", "=", pollId));
      yield* analytics
        .sessionFromCtx(ctx, { circleId: post.teamId })
        .capture("poll_closed", {
          poll_id: pollId,
          conversation_id: post.id,
          reason: "manual",
          respondent_count: Array.dedupe(votes.map((vote) => vote.memberId)).length,
          closure_version: poll.closureVersion + 1,
        })
        .pipe(
          defer,
          Effect.when(() => poll.closedAt === null),
        );
      yield* backgroundJobs("process-poll-closures", { payload: { pollId } }).pipe(defer);
    }),
  ),
  reopen: defineServerEffectMutator(
    PollDeadlineArgsSchema,
    Effect.fn("poll.reopen.server")(function* ({ args: { pollId, closesAt }, ctx }) {
      const analytics = yield* AnalyticsService;

      const { poll, post } = yield* findLockedPoll(pollId, ctx);
      const now = yield* Clock.currentTimeMillis;
      yield* pollClientMutators.reopen.effect({ args: { pollId, closesAt }, ctx });
      yield* analytics
        .sessionFromCtx(ctx, { circleId: post.teamId })
        .capture("poll_reopened", {
          poll_id: pollId,
          conversation_id: post.id,
          has_deadline: closesAt !== null,
        })
        .pipe(
          defer,
          Effect.when(
            () => poll.closedAt !== null || (poll.closesAt !== null && poll.closesAt <= now),
          ),
        );
    }),
  ),
};
