import type { ConnectChatProvider } from "@reintersect/effect/schema";
import type { ChatConversionNoticeTarget } from "#connect/chat/types";
import type { defineChatConversionNoticeJob, defineChatTitleJob } from "#jobDefinitions/chatJobs";
import { Effect } from "effect";
import { CircleTimelineWriter } from "#circleTimeline/writer";
import { retitleChatConversation } from "#connect/chat/title";
import { implementJob } from "#lib/jobs/index";

export interface ChatTitleJobOptions<Provider extends ConnectChatProvider> {
  readonly definition: ReturnType<typeof defineChatTitleJob<Provider>>;
  readonly provider: Provider;
}

export const makeChatTitleJob = <Provider extends ConnectChatProvider>({
  definition,
  provider,
}: ChatTitleJobOptions<Provider>) =>
  implementJob(definition, {
    run: Effect.fn("ConnectChatTitleJob.run")(function* ({ objectId }) {
      const outcome = yield* retitleChatConversation(objectId).pipe(
        Effect.provide(CircleTimelineWriter.DefaultWithoutDependencies),
      );

      yield* Effect.annotateCurrentSpan({
        "connect.object_id": objectId,
        [`connect.${provider}.title.outcome`]: outcome,
      });
    }),
  });

export interface ChatConversionNoticeJobOptions<Provider extends ConnectChatProvider, E, R> {
  readonly definition: ReturnType<typeof defineChatConversionNoticeJob<Provider>>;
  readonly post: (target: ChatConversionNoticeTarget) => Effect.Effect<void, E, R>;
}

export const makeChatConversionNoticeJob = <Provider extends ConnectChatProvider, E, R>({
  definition,
  post,
}: ChatConversionNoticeJobOptions<Provider, E, R>) => implementJob(definition, { run: post });
