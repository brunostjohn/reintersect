import type { ConnectChatProvider } from "@reintersect/effect/schema";
import type { ChatConversionNoticeTarget } from "#connect/chat/types";
import { Effect, Schema } from "effect";
import { CircleTimelineWriter } from "#circleTimeline/writer";
import { retitleChatConversation } from "#connect/chat/title";
import { CHAT_CONVERSION_NOTICE_JOB_IDS, CHAT_TITLE_JOB_IDS } from "#connect/chat/types";
import { createJob } from "#lib/jobs/index";

const CHAT_CONVERSION_NOTICE_PEER_KEYS = {
  slack: "slackPeerId",
  discord: "discordPeerId",
} as const satisfies Record<ConnectChatProvider, string>;

const conversionNoticePayload = (
  peerKey: (typeof CHAT_CONVERSION_NOTICE_PEER_KEYS)[ConnectChatProvider],
) =>
  Schema.Struct({
    chatPeerId: Schema.propertySignature(Schema.String).pipe(Schema.fromKey(peerKey)),
    convertedPeerId: Schema.String,
  });

export const makeChatTitleJob = <Provider extends ConnectChatProvider>(provider: Provider) =>
  createJob({
    id: CHAT_TITLE_JOB_IDS[provider],
    payload: Schema.Struct({ objectId: Schema.String }),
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
  readonly provider: Provider;
  readonly post: (target: ChatConversionNoticeTarget) => Effect.Effect<void, E, R>;
}

export const makeChatConversionNoticeJob = <Provider extends ConnectChatProvider, E, R>({
  provider,
  post,
}: ChatConversionNoticeJobOptions<Provider, E, R>) =>
  createJob({
    id: CHAT_CONVERSION_NOTICE_JOB_IDS[provider],
    payload: conversionNoticePayload(CHAT_CONVERSION_NOTICE_PEER_KEYS[provider]),
    run: post,
  });
