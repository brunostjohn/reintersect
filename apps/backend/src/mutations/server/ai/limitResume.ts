import { BackgroundJobs, limitedTurnResumeJob } from "@reintersect/background-jobs";
import { TransactionService } from "@reintersect/effect/clientServices";
import { AnalyticsService } from "@reintersect/effect/services";
import { defer } from "@reintersect/effect/utils";
import { builder } from "@reintersect/zero";
import { aiClientMutators, ResumeWhenAvailableArgsSchema } from "@reintersect/zero/mutations";
import { Clock, Effect, Option } from "effect";
import { defineServerEffectMutator } from "#zero/effect/server";

export const aiLimitResumeServerMutators = {
  resumeWhenAvailable: defineServerEffectMutator(
    ResumeWhenAvailableArgsSchema,
    Effect.fn("ai.resumeWhenAvailable.server")(function* ({
      args: { conversationId, assistantMessageId, ...restArgs },
      ctx,
    }) {
      const tx = yield* TransactionService;
      const schedule = yield* BackgroundJobs;
      const analytics = yield* AnalyticsService;

      yield* Effect.annotateCurrentSpan({ "gen_ai.conversation.id": conversationId });

      const scheduled = yield* aiClientMutators.resumeWhenAvailable.effect({
        args: { conversationId, assistantMessageId, ...restArgs },
        ctx,
      });

      if (Option.isNone(scheduled)) return;

      const { failedStreamId, resetsAt, resumeAt } = scheduled.value;
      const now = yield* Clock.currentTimeMillis;
      const conversation = yield* tx
        .run(builder.memberAgentConversation.where("id", "=", conversationId).one())
        .pipe(Effect.andThen(Option.fromNullable));

      yield* defer(
        schedule(
          "resume-limited-agent-turn",
          limitedTurnResumeJob({
            conversationId,
            memberId: ctx.memberId,
            assistantMessageId,
            failedStreamId,
            resumeAt,
            now,
          }),
        ),
      );
      yield* defer(
        analytics.sessionFromCtx(ctx).capture("agent_turn_resume_scheduled", {
          conversation_id: conversationId,
          agent_kind: conversation.conversationType,
          resets_in_ms: Math.max(0, resetsAt - now),
          requested_by: "member",
          $insert_id: `agent-turn-resume-scheduled-${failedStreamId}`,
        }),
      );
    }),
  ),
};
