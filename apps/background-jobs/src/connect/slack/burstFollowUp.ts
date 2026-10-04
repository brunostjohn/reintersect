import type { SlackApiError, SlackTokenInvalidError } from "@reintersect/effect/errors";
import type { BurstFollowUp, SlackBaseContext } from "#connect/slack/types";
import type { AddJobError, GetQueueError } from "#exports/errors/index";
import { PrismaService } from "@reintersect/database";
import { Slack } from "@reintersect/effect/services";
import { Duration, Effect, Match, Option } from "effect";
import { lockSlackPeer } from "#connect/slack/burst";
import { SLACK_FOLLOW_REACTION, SLACK_TITLE_SETTLE } from "#connect/slack/types";
import { ConnectApplyRateLimitedError } from "#connect/types";
import { BackgroundJobs } from "#exports/services/backgroundJobs";

const SETTLE_MS = Duration.toMillis(SLACK_TITLE_SETTLE);

const DEDUPLICATION_HEADROOM_MS = 1000;

const TITLE_JOB_OPTIONS = {
  attempts: 2,
  backoff: { type: "exponential", delay: 5000, jitter: 0.2 },
} as const;

const scheduleTitle = Effect.fn("connect.slack.scheduleTitle")(function* (objectId: string) {
  const schedule = yield* BackgroundJobs;

  const logFailure = (cause: AddJobError | GetQueueError) =>
    Effect.logWarning("Failed to schedule the Slack conversation title", { cause, objectId });

  yield* schedule("connect-slack-title", {
    payload: { objectId },
    ...TITLE_JOB_OPTIONS,
    delay: SETTLE_MS,
    deduplication: {
      id: `connect-slack-title:${objectId}`,
      ttl: SETTLE_MS - DEDUPLICATION_HEADROOM_MS,
      extend: true,
      replace: true,
    },
  }).pipe(Effect.asVoid, Effect.catchTags({ AddJobError: logFailure, GetQueueError: logFailure }));
});

interface AcknowledgedAnchor {
  readonly anchorObjectId: string;
  readonly anchorTs: string;
}

const recordAcknowledgement = Effect.fn("connect.slack.recordAcknowledgement")(function* (
  slackPeerId: string,
  anchorObjectId: string,
) {
  const db = yield* PrismaService;

  yield* db.$transaction(
    Effect.gen(function* () {
      yield* lockSlackPeer(slackPeerId);

      const anchor = yield* db.connectReplica.findUnique({
        where: { objectId_peerId: { objectId: anchorObjectId, peerId: slackPeerId } },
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

const acknowledgeAnchor = Effect.fn("connect.slack.acknowledgeAnchor")(function* (
  { connection, slack, sourcePeer }: SlackBaseContext,
  { anchorObjectId, anchorTs }: AcknowledgedAnchor,
) {
  const client = yield* Slack;

  const logFailure = (error: SlackApiError | SlackTokenInvalidError) =>
    Effect.logWarning("Failed to react to a Slack conversation", {
      error: error._tag,
      connectionId: connection.id,
    });

  yield* client
    .reactionsAdd({
      token: slack.token,
      channelId: slack.channelId,
      ts: anchorTs,
      name: SLACK_FOLLOW_REACTION,
    })
    .pipe(
      Effect.zipRight(recordAcknowledgement(sourcePeer.id, anchorObjectId)),
      Effect.catchTags({
        SlackRateLimitedError: ({ retryAfterMs }) =>
          new ConnectApplyRateLimitedError({ retryAfterMs }),
        SlackApiError: logFailure,
        SlackTokenInvalidError: logFailure,
      }),
    );
});

export const runBurstFollowUp = (context: SlackBaseContext, followUp: BurstFollowUp) =>
  Match.value(followUp).pipe(
    Match.tagsExhaustive({
      Opened: ({ anchorObjectId, anchorTs, acknowledge, retitle }) =>
        scheduleTitle(anchorObjectId).pipe(
          Effect.when(() => retitle),
          Effect.zipRight(
            acknowledgeAnchor(context, { anchorObjectId, anchorTs }).pipe(
              Effect.when(() => acknowledge),
            ),
          ),
          Effect.asVoid,
        ),
      Joined: ({ anchorObjectId }) => scheduleTitle(anchorObjectId),
    }),
  );
