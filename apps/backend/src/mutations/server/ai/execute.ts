import { BackgroundJobs } from "@reintersect/background-jobs";
import { TransactionService } from "@reintersect/effect/clientServices";
import { AnalyticsService, validateModelSelection } from "@reintersect/effect/services";
import { defer } from "@reintersect/effect/utils";
import { validateTiptapDocument } from "@reintersect/tiptap/isomorphic/validators";
import { builder } from "@reintersect/zero";
import { NotAllowedException } from "@reintersect/zero/effect/errors";
import { inAccessibleTeam } from "@reintersect/zero/helpers";
import { aiExecuteClientMutators, ExecutePostArgsSchema } from "@reintersect/zero/mutations";
import { Array, Effect, HashSet, Option, Schema } from "effect";
import { defineServerEffectMutator } from "#zero/effect/server";
import { AgentUserContentSchema } from "./contentSchemas.ts";
import { acquireGenerationLock } from "./generationLock.ts";
import { withScheduleRollback } from "./scheduleGeneration.ts";

const EXECUTE_LEDGER_COUNT_LIMIT = 50;

export const aiExecuteServerMutators = {
  executePost: defineServerEffectMutator(
    Schema.Struct({
      ...ExecutePostArgsSchema.fields,
      note: Schema.optional(AgentUserContentSchema),
    }),
    Effect.fn("ai.executePost.server")(function* ({ args: { note, ...args }, ctx }) {
      const tx = yield* TransactionService;
      const scheduleJob = yield* BackgroundJobs;
      const analytics = yield* AnalyticsService;

      yield* Effect.annotateCurrentSpan({
        "chat.stream_id": args.streamId,
        "gen_ai.conversation.id": args.conversationId,
        "gen_ai.provider.name": args.modelProvider,
        "gen_ai.request.model": args.modelId,
        "reintersect.post.id": args.postId,
      });

      const existing = yield* tx
        .run(builder.memberAgentConversation.where("id", "=", args.conversationId).one())
        .pipe(Effect.map(Option.fromNullable));
      const replay = yield* Option.match(existing, {
        onNone: () => Effect.succeed(false),
        onSome: (conversation) =>
          Effect.succeed(conversation).pipe(
            Effect.filterOrFail(
              (owned) => owned.memberId === ctx.memberId,
              () =>
                new NotAllowedException({
                  message: "This conversation belongs to another member.",
                }),
            ),
            Effect.as(true),
          ),
      });

      if (replay) return;

      const validatedNote = yield* Option.fromNullable(note).pipe(
        Option.map((document) => validateTiptapDocument({ type: "resolutionNote", document })),
        Effect.transposeOption,
        Effect.map(Option.getOrUndefined),
      );

      yield* validateModelSelection({
        modelProvider: args.modelProvider,
        userId: ctx.userId,
        modelId: args.modelId,
        reasoningEffort: args.reasoningEffort,
      }).pipe(
        Effect.catchTags({
          ModelCredentialsMissingError: () =>
            new NotAllowedException({ message: "Connect this model provider before executing." }),
          ModelNotAvailableError: () =>
            new NotAllowedException({
              message: "This model isn't available on your subscription.",
            }),
          ReasoningEffortUnsupportedError: () =>
            new NotAllowedException({
              message: "This model doesn't support the selected reasoning effort.",
            }),
        }),
      );

      yield* aiExecuteClientMutators.executePost.effect({
        args: { ...args, note: validatedNote },
        ctx,
      });

      const share = yield* tx
        .run(builder.sharedCircleToMemberAgentConversation.where("id", "=", args.shareId).one())
        .pipe(Effect.andThen(Option.fromNullable));

      const [resourceRows, outgoingLinks, incomingLinks] = yield* Effect.all([
        tx.run(
          builder.postResource
            .where("postId", "=", args.postId)
            .where("dismissedAt", "IS", null)
            .limit(EXECUTE_LEDGER_COUNT_LIMIT),
        ),
        tx.run(
          builder.postLink
            .where("fromPostId", "=", args.postId)
            .where("dismissedAt", "IS", null)
            .whereExists("toPost", inAccessibleTeam(ctx))
            .limit(EXECUTE_LEDGER_COUNT_LIMIT),
        ),
        tx.run(
          builder.postLink
            .where("toPostId", "=", args.postId)
            .where("dismissedAt", "IS", null)
            .whereExists("fromPost", inAccessibleTeam(ctx))
            .limit(EXECUTE_LEDGER_COUNT_LIMIT),
        ),
      ]);
      const linkedPostIds = HashSet.fromIterable([
        ...Array.map(outgoingLinks, ({ toPostId }) => toPostId),
        ...Array.map(incomingLinks, ({ fromPostId }) => fromPostId),
      ]);
      const resourceCount = Array.countBy(resourceRows, ({ boundBy }) => boundBy !== "dismissed");

      const unlockId = yield* acquireGenerationLock(args.conversationId);

      const session = analytics.sessionFromCtx(ctx, { circleId: share.teamId });

      yield* defer(
        withScheduleRollback(
          scheduleJob("run-generation", {
            idempotencyKey: args.streamId,
            payload: {
              memberId: ctx.memberId,
              chatId: args.conversationId,
              modelProvider: args.modelProvider,
              modelId: args.modelId,
              streamId: args.streamId,
              reasoningEffort: args.reasoningEffort,
              unlockId,
              assistantMessageId: args.assistantMessageId,
              assistantEventId: args.assistantEventId,
              posthogSessionId: args.posthogSessionId,
            },
          }),
          { conversationId: args.conversationId, unlockId },
        ),
        session.capture("agent_execute_started", {
          conversation_id: args.conversationId,
          post_id: args.postId,
          target_circle_id: share.teamId,
          resource_count: resourceCount,
          linked_post_count: HashSet.size(linkedPostIds),
        }),
      );
    }),
  ),
};
