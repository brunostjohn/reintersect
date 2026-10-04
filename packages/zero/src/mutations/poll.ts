import type { SessionCtx } from "#helpers/index";
import { TransactionService } from "@reintersect/effect/clientServices";
import { PollDeadlineSchema } from "@reintersect/tiptap/isomorphic";
import { Array, Clock, Effect, Option, Schema } from "effect";
import { builder } from "#builder";
import { defineEffectMutator } from "#effect/client";
import { InvalidArgumentException, NotAllowedException } from "#effect/errors";
import { assertCircleWritable, findLockedAccessiblePost } from "#mutations/lockedEntities";

export const PollIdArgsSchema = Schema.Struct({ pollId: Schema.String });

export const PollResponseArgsSchema = Schema.Struct({
  pollId: Schema.String,
  optionIds: Schema.Array(Schema.String).pipe(Schema.maxItems(20)),
});

export const PollDeadlineArgsSchema = Schema.Struct({
  pollId: Schema.String,
  closesAt: PollDeadlineSchema,
});

export const findLockedPoll = Effect.fn("poll.findLocked.client")(function* (
  pollId: string,
  ctx: SessionCtx,
) {
  const tx = yield* TransactionService;

  const candidate = yield* tx
    .run(builder.poll.where("id", "=", pollId).one())
    .pipe(Effect.andThen(Option.fromNullable));
  const post = yield* findLockedAccessiblePost({ postId: candidate.postId, ctx });
  const poll = yield* tx
    .run(
      builder.poll
        .where("id", "=", pollId)
        .related("options", (q) => q.orderBy("position", "asc"))
        .one(),
    )
    .pipe(Effect.andThen(Option.fromNullable));

  return { poll, post };
});

const assertAuthor = (authorId: string, memberId: string) =>
  Effect.fail(
    new NotAllowedException({ message: "Only the poll author can manage this poll" }),
  ).pipe(Effect.when(() => authorId !== memberId));

const validateDeadline = (closesAt: number | null, now: number) =>
  Effect.fail(
    new InvalidArgumentException({
      message: "The poll deadline must be in the future",
      argumentName: "closesAt",
    }),
  ).pipe(Effect.when(() => closesAt !== null && closesAt <= now));

export const pollClientMutators = {
  setResponse: defineEffectMutator(
    PollResponseArgsSchema,
    Effect.fn("poll.setResponse.client")(function* ({ args: { pollId, optionIds }, ctx }) {
      const tx = yield* TransactionService;

      const { poll, post } = yield* findLockedPoll(pollId, ctx);
      yield* assertCircleWritable(post.teamId);
      const now = yield* Clock.currentTimeMillis;
      if (poll.closedAt !== null || (poll.closesAt !== null && poll.closesAt <= now)) {
        return yield* new NotAllowedException({ message: "This poll is closed" });
      }
      if (
        (!poll.allowMultiple && optionIds.length > 1) ||
        Array.dedupe(optionIds).length !== optionIds.length ||
        optionIds.some((id) => !poll.options.some((option) => option.id === id))
      ) {
        return yield* new InvalidArgumentException({
          message: "Select valid options from this poll",
          argumentName: "optionIds",
        });
      }

      const previous = yield* tx.run(
        builder.pollVote.where("pollId", "=", pollId).where("memberId", "=", ctx.memberId),
      );
      yield* Effect.forEach(
        previous.filter((vote) => !optionIds.includes(vote.optionId)),
        (vote) => tx.mutate.pollVote.delete({ id: vote.id }),
        { discard: true },
      );
      yield* Effect.forEach(
        optionIds.filter((id) => !previous.some((vote) => vote.optionId === id)),
        (optionId) =>
          tx.mutate.pollVote.insert({
            id: `${pollId}:${ctx.memberId}:${optionId}`,
            pollId,
            optionId,
            memberId: ctx.memberId,
            createdAt: now,
          }),
        { discard: true },
      );
      const remainingVote = yield* tx
        .run(builder.pollVote.where("pollId", "=", pollId).one())
        .pipe(Effect.map(Option.fromNullable));
      const firstVotedAt = Option.match(remainingVote, {
        onNone: () => null,
        onSome: () => poll.firstVotedAt ?? now,
      });
      yield* tx.mutate.poll
        .update({ id: pollId, firstVotedAt, updatedAt: now })
        .pipe(Effect.when(() => firstVotedAt !== poll.firstVotedAt));
    }),
  ),
  setDeadline: defineEffectMutator(
    PollDeadlineArgsSchema,
    Effect.fn("poll.setDeadline.client")(function* ({ args: { pollId, closesAt }, ctx }) {
      const tx = yield* TransactionService;

      const { poll, post } = yield* findLockedPoll(pollId, ctx);
      yield* assertCircleWritable(post.teamId);
      const now = yield* Clock.currentTimeMillis;
      yield* assertAuthor(poll.createdByMemberId, ctx.memberId);
      yield* validateDeadline(closesAt, now);
      if (poll.closedAt !== null || (poll.closesAt !== null && poll.closesAt <= now)) {
        return yield* new NotAllowedException({
          message: "Reopen the poll to change its deadline",
        });
      }

      yield* tx.mutate.poll.update({ id: pollId, closesAt, updatedAt: now });
    }),
  ),
  close: defineEffectMutator(
    PollIdArgsSchema,
    Effect.fn("poll.close.client")(function* ({ args: { pollId }, ctx }) {
      const tx = yield* TransactionService;

      const { poll, post } = yield* findLockedPoll(pollId, ctx);
      yield* assertCircleWritable(post.teamId);
      const now = yield* Clock.currentTimeMillis;
      yield* assertAuthor(poll.createdByMemberId, ctx.memberId);
      if (poll.closedAt !== null) return;

      yield* tx.mutate.poll.update({
        id: pollId,
        closedAt: now,
        closedByMemberId: ctx.memberId,
        closureVersion: poll.closureVersion + 1,
        updatedAt: now,
      });
    }),
  ),
  reopen: defineEffectMutator(
    PollDeadlineArgsSchema,
    Effect.fn("poll.reopen.client")(function* ({ args: { pollId, closesAt }, ctx }) {
      const tx = yield* TransactionService;

      const { poll, post } = yield* findLockedPoll(pollId, ctx);
      yield* assertCircleWritable(post.teamId);
      const now = yield* Clock.currentTimeMillis;
      yield* assertAuthor(poll.createdByMemberId, ctx.memberId);
      yield* validateDeadline(closesAt, now);
      if (poll.closedAt === null && (poll.closesAt === null || poll.closesAt > now)) return;

      yield* tx.mutate.poll.update({
        id: pollId,
        closedAt: null,
        closedByMemberId: null,
        closesAt,
        updatedAt: now,
      });
    }),
  ),
};
