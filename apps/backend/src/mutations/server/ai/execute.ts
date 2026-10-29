import { BackgroundJobs } from "@reintersect/background-jobs";
import { TransactionService } from "@reintersect/effect/clientServices";
import { isLiveCallWindow } from "@reintersect/effect/schema";
import {
  AnalyticsService,
  CredentialOwner,
  validateModelSelection,
} from "@reintersect/effect/services";
import { defer } from "@reintersect/effect/utils";
import { validateTiptapDocument } from "@reintersect/tiptap/isomorphic/validators";
import { builder } from "@reintersect/zero";
import { InvalidArgumentException, NotAllowedException } from "@reintersect/zero/effect/errors";
import { inAccessibleTeam } from "@reintersect/zero/helpers";
import { aiExecuteClientMutators, ExecutePostArgsSchema } from "@reintersect/zero/mutations";
import { acquireGenerationLock, withScheduleRollback } from "@reintersect/zero/server";
import { Array, Clock, Effect, HashSet, Option, Schema } from "effect";
import { deferConversationStatusEvent } from "#circleChat/statusEvents";
import { publishStoryAccessChange } from "#collab/auth/publish";
import { defineServerEffectMutator } from "#zero/effect/server";
import { guardAgentRollout } from "./agentRollout.ts";
import { AgentUserContentSchema } from "./contentSchemas.ts";
import {
  claimCallDoIt,
  releaseCallDoIt,
  requireCallDoIt,
  requireCallDoItPost,
  shareRunningDoIt,
} from "./executeCall.ts";
import { requireVoiceMemoDoIt } from "./executeVoiceMemo.ts";

const EXECUTE_LEDGER_COUNT_LIMIT = 50;

export const aiExecuteServerMutators = {
  executePost: defineServerEffectMutator(
    Schema.Struct({
      ...ExecutePostArgsSchema.fields,
      note: Schema.optional(AgentUserContentSchema),
    }),
    Effect.fn("ai.executePost.server")(function* ({
      args: { note, call, voiceMemo, conversationType = "reintersect", ...args },
      ctx,
    }) {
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

      if (call !== undefined && voiceMemo !== undefined) {
        return yield* new InvalidArgumentException({
          argumentName: "voiceMemo",
          message: "Do it takes a call window or a voice memo window, not both.",
        });
      }

      yield* Effect.transposeMapOption(Option.fromNullable(voiceMemo), (window) =>
        requireVoiceMemoDoIt({ window, postId: args.postId, organizationId: ctx.orgId }),
      );

      const callDoIt = yield* Effect.transposeMapOption(Option.fromNullable(call), (window) =>
        requireCallDoItPost({ postId: args.postId, ctx }).pipe(
          Effect.zipRight(
            requireCallDoIt({
              window,
              postId: args.postId,
              memberId: ctx.memberId,
              organizationId: ctx.orgId,
              note: validatedNote,
            }),
          ),
          Effect.map((checked) => ({ ...checked, window })),
        ),
      );
      const liveCallDoIt = Option.flatMap(callDoIt, ({ window, ...checked }) =>
        Option.map(Option.liftPredicate(window, isLiveCallWindow), (live) => ({
          ...checked,
          window: live,
        })),
      );

      yield* guardAgentRollout({ conversationType, orgId: ctx.orgId, userId: ctx.userId });

      yield* validateModelSelection({
        modelProvider: args.modelProvider,
        owner: CredentialOwner.User({ userId: ctx.userId }),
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
        args: { ...args, conversationType, note: validatedNote, call, voiceMemo },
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

      yield* Option.match(liveCallDoIt, {
        onNone: () => Effect.void,
        onSome: ({ window }) => claimCallDoIt({ window, memberId: ctx.memberId }),
      });

      const unlockId = yield* acquireGenerationLock(args.conversationId).pipe(
        Effect.tapError(() =>
          Option.match(liveCallDoIt, {
            onNone: () => Effect.void,
            onSome: ({ window }) => releaseCallDoIt(window),
          }),
        ),
      );
      const startedAt = new Date(yield* Clock.currentTimeMillis);

      const session = analytics.sessionFromCtx(ctx, { circleId: share.teamId });

      yield* deferConversationStatusEvent({
        teamId: share.teamId,
        postId: args.postId,
        event: { _tag: "Run", runId: args.conversationId, state: "started" },
        atMs: startedAt.getTime(),
      });
      yield* defer(
        withScheduleRollback(
          scheduleJob("run-generation", {
            idempotencyKey: args.streamId,
            payload: {
              memberId: ctx.memberId,
              chatId: args.conversationId,
              conversationType,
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
          call_id: call?.callId ?? null,
          ...(voiceMemo === undefined ? {} : { voice_memo_id: voiceMemo.memoId }),
          agent_kind: conversationType,
        }),
        publishStoryAccessChange({ _tag: "agentChat", agentConversationId: args.conversationId }),
        ...Option.match(liveCallDoIt, {
          onNone: () => [],
          onSome: ({ call: room, name, task, window }) => [
            shareRunningDoIt({
              call: room,
              doIt: {
                echoId: window.echoId,
                memberId: ctx.memberId,
                name,
                conversationId: args.conversationId,
                task,
                state: "running",
                summary: null,
                startedAt,
                finishedAt: null,
              },
            }),
          ],
        }),
      );
    }),
  ),
};
