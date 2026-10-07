import type { ConnectChatProvider } from "@reintersect/effect/schema";
import type { ChatConversionNoticeTarget } from "#connect/chat/types";
import { Effect, Match } from "effect";
import { CHAT_CONVERSION_NOTICE_JOB_IDS } from "#connect/chat/types";
import { BackgroundJobs } from "#exports/services/backgroundJobs";

const CHAT_CONVERSION_NOTICE_RETRY = {
  attempts: 5,
  backoff: { type: "exponential", delay: 5000, jitter: 0.2 },
} as const;

export interface ScheduleChatConversionNoticeOptions extends ChatConversionNoticeTarget {
  readonly provider: ConnectChatProvider;
}

export const scheduleChatConversionNotice = Effect.fn("connect.chat.scheduleConversionNotice")(
  function* ({ provider, ...target }: ScheduleChatConversionNoticeOptions) {
    const schedule = yield* BackgroundJobs;

    const request = {
      payload: target,
      idempotencyKey: target.chatPeerId,
      ...CHAT_CONVERSION_NOTICE_RETRY,
    };

    yield* Match.value(provider).pipe(
      Match.when("slack", () => schedule(CHAT_CONVERSION_NOTICE_JOB_IDS.slack, request)),
      Match.when("discord", () => schedule(CHAT_CONVERSION_NOTICE_JOB_IDS.discord, request)),
      Match.exhaustive,
    );
  },
);
