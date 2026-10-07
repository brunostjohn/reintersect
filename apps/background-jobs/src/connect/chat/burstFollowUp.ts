import type { ConnectChatProvider } from "@reintersect/effect/schema";
import type { ChatBurstFollowUp } from "#connect/chat/types";
import type { ConnectApplyRateLimitedError } from "#connect/types";
import type { AddJobError, GetQueueError } from "#exports/errors/index";
import { PrismaService } from "@reintersect/database";
import { Duration, Effect, Match, Option } from "effect";
import { lockChatPeer } from "#connect/chat/burst";
import { CHAT_TITLE_JOB_IDS, CHAT_TITLE_SETTLE } from "#connect/chat/types";
import { BackgroundJobs } from "#exports/services/backgroundJobs";

const SETTLE_MS = Duration.toMillis(CHAT_TITLE_SETTLE);

const DEDUPLICATION_HEADROOM_MS = 1000;

const chatTitleJobOptions = (jobId: string, objectId: string) =>
  ({
    payload: { objectId },
    attempts: 2,
    backoff: { type: "exponential", delay: 5000, jitter: 0.2 },
    delay: SETTLE_MS,
    deduplication: {
      id: `${jobId}:${objectId}`,
      ttl: SETTLE_MS - DEDUPLICATION_HEADROOM_MS,
      extend: true,
      replace: true,
    },
  }) as const;

const scheduleChatTitle = Effect.fn("connect.chat.scheduleTitle")(function* (
  provider: ConnectChatProvider,
  objectId: string,
) {
  const schedule = yield* BackgroundJobs;

  const logFailure = (cause: AddJobError | GetQueueError) =>
    Effect.logWarning("Failed to schedule the chat conversation title", {
      cause,
      objectId,
      provider,
    });

  yield* Match.value(provider).pipe(
    Match.when("slack", () =>
      schedule(CHAT_TITLE_JOB_IDS.slack, chatTitleJobOptions(CHAT_TITLE_JOB_IDS.slack, objectId)),
    ),
    Match.when("discord", () =>
      schedule(
        CHAT_TITLE_JOB_IDS.discord,
        chatTitleJobOptions(CHAT_TITLE_JOB_IDS.discord, objectId),
      ),
    ),
    Match.exhaustive,
    Effect.asVoid,
    Effect.catchTags({ AddJobError: logFailure, GetQueueError: logFailure }),
  );
});

const recordAcknowledgement = Effect.fn("connect.chat.recordAcknowledgement")(function* (
  chatPeerId: string,
  anchorObjectId: string,
) {
  const db = yield* PrismaService;

  yield* db.$transaction(
    Effect.gen(function* () {
      yield* lockChatPeer(chatPeerId);

      const anchor = yield* db.connectReplica.findUnique({
        where: { objectId_peerId: { objectId: anchorObjectId, peerId: chatPeerId } },
        select: { id: true, burstState: true },
      });
      const pending = Option.flatMap(Option.fromNullable(anchor), ({ id, burstState }) =>
        Option.map(
          Option.filter(Option.fromNullable(burstState), ({ acknowledged }) => !acknowledged),
          (state) => ({ id, state }),
        ),
      );

      yield* Effect.transposeMapOption(pending, ({ id, state }) =>
        db.connectReplica.update({
          where: { id },
          data: { burstState: { ...state, acknowledged: true } },
          select: { id: true },
        }),
      );
    }),
  );
});

export interface RunChatBurstFollowUpOptions<ReactionR> {
  readonly provider: ConnectChatProvider;
  readonly chatPeerId: string;
  readonly followUp: ChatBurstFollowUp;
  readonly addFollowReaction: (
    anchorId: string,
  ) => Effect.Effect<boolean, ConnectApplyRateLimitedError, ReactionR>;
}

export const runChatBurstFollowUp = <ReactionR>({
  provider,
  chatPeerId,
  followUp,
  addFollowReaction,
}: RunChatBurstFollowUpOptions<ReactionR>) =>
  Match.value(followUp).pipe(
    Match.tagsExhaustive({
      Opened: ({ anchorObjectId, anchorId, acknowledge, retitle }) =>
        scheduleChatTitle(provider, anchorObjectId).pipe(
          Effect.when(() => retitle),
          Effect.zipRight(
            addFollowReaction(anchorId).pipe(
              Effect.flatMap((reacted) =>
                recordAcknowledgement(chatPeerId, anchorObjectId).pipe(Effect.when(() => reacted)),
              ),
              Effect.when(() => acknowledge),
            ),
          ),
          Effect.asVoid,
        ),
      Joined: ({ anchorObjectId }) => scheduleChatTitle(provider, anchorObjectId),
    }),
  );
