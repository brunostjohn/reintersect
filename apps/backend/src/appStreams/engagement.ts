import type { SessionCtx } from "@reintersect/zero/helpers";
import type { AppConversationEngagementSignalSchema } from "@reintersect/zero/mutations";
import { TransactionService } from "@reintersect/effect/clientServices";
import { AnalyticsService } from "@reintersect/effect/services";
import { defer } from "@reintersect/effect/utils";
import { builder } from "@reintersect/zero";
import { appConversationClientMutators } from "@reintersect/zero/mutations";
import { Effect, Option } from "effect";
import { schedulePostMemoryExtraction } from "#agentMemorySync";

interface EngageAppConversationOptions {
  postId: string;
  signal: typeof AppConversationEngagementSignalSchema.Type;
  subject: SessionCtx;
}

export const engageAppConversation = Effect.fn("appStreams.engageAppConversation")(function* ({
  postId,
  signal,
  subject,
}: EngageAppConversationOptions) {
  const tx = yield* TransactionService;
  const analytics = yield* AnalyticsService;

  const result = yield* appConversationClientMutators.engage.effect({
    args: { postId, signal },
    ctx: subject,
  });
  const engagedStreamId = yield* tx
    .run(builder.teamMessageBoardPost.where("id", "=", postId).one())
    .pipe(
      Effect.map((post) => Option.fromNullable(post?.appStreamId)),
      Effect.when(() => result.changed),
      Effect.map(Option.flatten),
    );

  yield* Option.match(engagedStreamId, {
    onNone: () => Effect.void,
    onSome: (appStreamId) =>
      defer(
        schedulePostMemoryExtraction(postId),
        analytics
          .sessionFromCtx(subject, { circleId: result.teamId })
          .capture("app_conversation_engaged", {
            stream_id: appStreamId,
            conversation_id: postId,
            signal,
          }),
      ),
  });

  return result;
});
