import {
  clampSortPath,
  decodeUlidTime,
  deterministicUlid,
  withUlidTimestamp,
} from "@reintersect/database/ulid";
import { isActiveDecisionRunStatus } from "@reintersect/decisions/utils";
import { TransactionService } from "@reintersect/effect/clientServices";
import { CIRCLE_AGENT_ACTOR_ID, Cuid2Schema, UlidSchema } from "@reintersect/effect/schema";
import { Array, Clock, Effect, Option, Schema } from "effect";
import { builder } from "#builder";
import { defineEffectMutator } from "#effect/client";
import { teamHead } from "#helpers/index";
import { circleAgentChatMutators } from "#mutations/circleAgent.chat";
import { circleAgentReactMutators } from "#mutations/circleAgent.react";
import { lockSystemCircle } from "#mutations/circleChat/access";
import { insertStreamEntry } from "#mutations/circleChat/surface";
import { advanceReplyActivity, insertReplyEventRows } from "#mutations/comment.utils";
import { DecisionPostNotFoundError, decisionClientMutators } from "#mutations/decision";
import { rejectUnfiledPolls } from "#mutations/documentPolls";
import {
  assertCircleWritable,
  findLockedAccessiblePost,
  findLockedAccessiblePostWithTeam,
} from "#mutations/lockedEntities";

export class UnpromptedChatCircleNotChatError extends Schema.TaggedError<UnpromptedChatCircleNotChatError>()(
  "UnpromptedChatCircleNotChatError",
  { teamId: Schema.String },
) {}

const millisecondAfterUlid = (id: string | null | undefined) =>
  Option.fromNullable(id).pipe(
    Option.filter((value) => Schema.is(UlidSchema)(value)),
    Option.map((ulid) => decodeUlidTime(ulid) + 1),
  );

export const circleAgentMutators = {
  ...circleAgentReactMutators,
  ...circleAgentChatMutators,
  postReply: defineEffectMutator(
    Schema.Struct({
      id: Cuid2Schema,
      postId: Schema.String,
      repliesToId: Schema.NullOr(Schema.String),
      replyToMessageId: Schema.optional(Schema.String),
      content: Schema.Any,
      createdAt: Schema.Int,
      eventId: UlidSchema,
      unattributed: Schema.optional(Schema.Boolean),
    }),
    Effect.fn("circleAgent.postReply.client")(function* ({
      args: {
        id,
        postId,
        repliesToId,
        replyToMessageId,
        content,
        createdAt,
        eventId,
        unattributed,
      },
      ctx,
    }) {
      const tx = yield* TransactionService;

      const existing = yield* tx.run(
        builder.teamMessageBoardPostComment.where("id", "=", id).one(),
      );

      yield* Effect.annotateCurrentSpan({ replyExisted: existing !== undefined });
      if (existing !== undefined) return;

      const { team } = yield* findLockedAccessiblePostWithTeam({ postId, ctx });

      yield* assertCircleWritable(team.id);
      yield* Effect.transposeMapOption(Option.fromNullable(replyToMessageId), (targetId) =>
        tx
          .run(
            builder.teamMessageBoardPostComment
              .where("id", "=", targetId)
              .where("teamId", "=", team.id)
              .one(),
          )
          .pipe(Effect.andThen(Option.fromNullable)),
      );

      const latestEvent = yield* tx.run(
        builder.teamMessageBoardPostEvent
          .where("rootPostId", "=", postId)
          .orderBy("id", "desc")
          .one(),
      );

      const effectiveAt = Math.max(
        createdAt,
        ...Array.getSomes([
          millisecondAfterUlid(latestEvent?.id),
          millisecondAfterUlid(teamHead(team).latestActivityId),
        ]),
      );
      const stampedEventId = withUlidTimestamp(eventId, effectiveAt);

      const placement = yield* insertReplyEventRows({
        id,
        postId,
        teamId: team.id,
        content,
        repliesToId: repliesToId ?? undefined,
        replyToMessageId,
        createdAt: effectiveAt,
        eventId: stampedEventId,
        authorId: CIRCLE_AGENT_ACTOR_ID,
        triggeredByMemberId: unattributed === true ? null : ctx.memberId,
        streamEntry: "whenSurfaceActive",
      });

      yield* advanceReplyActivity({
        postId,
        teamId: team.id,
        eventId: stampedEventId,
        mintedParent: placement.mintedParent,
      });
    }),
  ),

  startDecision: defineEffectMutator(
    Schema.Struct({
      postId: Schema.String,
      decisionRunId: Schema.String,
      resultDecisionId: Schema.String,
    }),
    Effect.fn("circleAgent.startDecision.client")(function* ({
      args: { postId, decisionRunId, resultDecisionId },
      ctx,
    }) {
      const tx = yield* TransactionService;

      const post = yield* findLockedAccessiblePost({ postId, ctx }).pipe(
        Effect.catchTag("NoSuchElementException", () => new DecisionPostNotFoundError({ postId })),
      );
      const sameRun = yield* tx.run(
        builder.teamMessageBoardPostDecisionRun.where("id", "=", decisionRunId).one(),
      );
      const activeRun = yield* Option.fromNullable(post.latestDecisionRunId).pipe(
        Option.map((latestRunId) =>
          tx
            .run(builder.teamMessageBoardPostDecisionRun.where("id", "=", latestRunId).one())
            .pipe(
              Effect.map((run) =>
                Option.fromNullable(run).pipe(
                  Option.filter((row) => isActiveDecisionRunStatus(row.status)),
                ),
              ),
            ),
        ),
        Effect.transposeOption,
        Effect.map(Option.flatten),
      );
      const reusedRunId = Option.orElse(
        Option.fromNullable(sameRun).pipe(Option.map((run) => run.id)),
        () => Option.map(activeRun, (run) => run.id),
      );

      yield* Effect.annotateCurrentSpan({ reusedRun: Option.isSome(reusedRunId) });

      yield* Option.match(reusedRunId, {
        onSome: () => Effect.void,
        onNone: () =>
          decisionClientMutators.decide.effect({
            args: {
              postId,
              decisionRunId,
              resultDecisionId,
              anchorReplyId: null,
              resolutionNote: null,
            },
            ctx,
          }),
      });
    }),
  ),
};

export const circleAgentSystemMutators = {
  postUnpromptedChatMessage: defineEffectMutator(
    Schema.Struct({
      teamId: Schema.String,
      messageId: Cuid2Schema,
      content: Schema.Any,
      turnId: Schema.String,
      replyToMessageId: Schema.optional(Schema.String),
    }),
    Effect.fn("circleAgent.postUnpromptedChatMessage.client")(function* ({
      args: { teamId, messageId, content, turnId, replyToMessageId },
    }) {
      const tx = yield* TransactionService;
      const now = yield* Clock.currentTimeMillis;

      yield* Effect.annotateCurrentSpan({ turnId });

      const team = yield* lockSystemCircle(teamId);

      if (team.kind !== "chat") return yield* new UnpromptedChatCircleNotChatError({ teamId });

      yield* assertCircleWritable(team.id);

      const existing = yield* tx.run(
        builder.teamMessageBoardPostComment.where("id", "=", messageId).one(),
      );

      yield* Effect.annotateCurrentSpan({ messageExisted: existing !== undefined });
      if (existing !== undefined) return { messageId };

      yield* Effect.transposeMapOption(Option.fromNullable(replyToMessageId), (targetId) =>
        tx
          .run(
            builder.teamMessageBoardPostComment
              .where("id", "=", targetId)
              .where("teamId", "=", team.id)
              .one(),
          )
          .pipe(Effect.andThen(Option.fromNullable)),
      );
      yield* rejectUnfiledPolls(content);

      const candidateEntryId = deterministicUlid(now, messageId);
      const entryId = clampSortPath({
        candidate: candidateEntryId,
        lastSortPath: teamHead(team).latestStreamEntryId ?? null,
        nowMs: now,
      });
      const createdAt = entryId === candidateEntryId ? now : decodeUlidTime(entryId);

      yield* tx.mutate.teamMessageBoardPostComment.insert({
        id: messageId,
        content,
        postId: null,
        teamId: team.id,
        replyToMessageId: replyToMessageId ?? null,
        filing: "pending",
        createdAt,
        updatedAt: createdAt,
        authorId: CIRCLE_AGENT_ACTOR_ID,
        triggeredByMemberId: null,
        internal: false,
        uploadStaged: false,
      });
      yield* insertStreamEntry({
        id: entryId,
        teamId: team.id,
        kind: "message",
        messageId,
        createdAt,
      });

      return { messageId };
    }),
  ),
};
