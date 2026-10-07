import type { ScheduleChatRosterSyncOptions } from "#connect/chat/rosterTypes";
import { CONNECT_ROSTER_SYNC_JOB_OPTIONS } from "@reintersect/effect/services/connect";
import { Effect, Layer } from "effect";
import { ConnectChatRosterScheduling } from "#connect/chat/rosterScheduling";
import { BackgroundJobs } from "#exports/services/backgroundJobs";

export const ConnectChatRosterSchedulerLive = Layer.effect(
  ConnectChatRosterScheduling,
  Effect.gen(function* () {
    const schedule = yield* BackgroundJobs;

    return {
      sync: Effect.fn("connect.chat.roster.scheduleSync")(function* ({
        peerId,
        key,
      }: ScheduleChatRosterSyncOptions) {
        yield* schedule("connect-chat-roster-sync", {
          payload: { peerId },
          idempotencyKey: key,
          ...CONNECT_ROSTER_SYNC_JOB_OPTIONS,
        });
      }),
    };
  }),
);
