import type { LoopDigestRange } from "#notifications/circleChat/types";
import { decodeUlidTime } from "@reintersect/database/ulid";
import { UlidSchema } from "@reintersect/effect/schema";
import { Array, Duration, Effect, Option, Schema } from "effect";
import { loopChangesSignals } from "#activity/signals/loopChanges";
import { createNotificationEpisode } from "#lib/notifications/index";
import { loadChatNotificationCircle } from "#notifications/circleChat/circle";
import {
  LOOP_DIGEST_NOTIFICATION,
  loadLoopChanges,
  loopDigestContent,
} from "#notifications/circleChat/loopChangesContent";
import { resolveLoopDigestRecipients } from "#notifications/circleChat/recipients";
import { withoutChatViewers } from "#notifications/circleChat/viewers";
import { filterCircleNotificationAlertRecipients } from "#notifications/notificationRecipientEligibility";

export class LoopDigestEmptyError extends Schema.TaggedError<LoopDigestEmptyError>()(
  "LoopDigestEmptyError",
  { teamId: Schema.String, throughActivityId: Schema.String },
) {}

const IMMEDIATE = { maximumDuration: Duration.zero, quietPeriod: Duration.zero };

const LOOP_DIGEST_EPISODE_SCHEDULE = {
  alertOnUpdate: true,
  initial: IMMEDIATE,
  subsequent: IMMEDIATE,
};

const LoopDigestEpisodeDataSchema = Schema.Struct({
  afterActivityId: Schema.NullOr(Schema.String),
});

interface RenderLoopDigestOptions extends LoopDigestRange {
  readonly firstActivityId: string;
}

const renderLoopDigest = Effect.fn("ConversationLoopChangesNotification.render")(function* ({
  firstActivityId,
  ...range
}: RenderLoopDigestOptions) {
  const circle = yield* loadChatNotificationCircle(range.teamId);
  const entries = yield* loadLoopChanges(range);

  return Option.map(
    Option.all({
      circle,
      entries: Option.liftPredicate(entries, Array.isNonEmptyArray),
    }),
    (found) => loopDigestContent({ ...found, ...range, firstActivityId }),
  );
});

export const ConversationLoopChangesNotification = createNotificationEpisode({
  id: LOOP_DIGEST_NOTIFICATION,
  activity: loopChangesSignals,
  payload: Schema.Struct({
    teamId: Schema.String,
    afterActivityId: Schema.NullOr(UlidSchema),
    throughActivityId: UlidSchema,
  }),
  digest: () => LOOP_DIGEST_EPISODE_SCHEDULE,
  membersToNotify: Effect.fn("ConversationLoopChangesNotification.membersToNotify")(
    function* (range) {
      const rendered = yield* renderLoopDigest({
        ...range,
        firstActivityId: range.throughActivityId,
      });

      if (Option.isNone(rendered)) return [];

      return yield* resolveLoopDigestRecipients(range.teamId);
    },
  ),
  extractActivity: ({ throughActivityId }) =>
    Effect.sync(() => ({
      id: throughActivityId,
      occurredAt: decodeUlidTime(throughActivityId),
    })),
  extractGroupId: ({ teamId }) => Effect.succeed(teamId),
  filterAlertRecipients: (memberIds, { teamId }) =>
    filterCircleNotificationAlertRecipients({ memberIds, teamId }).pipe(
      Effect.flatMap((eligible) =>
        withoutChatViewers({
          memberIds: eligible,
          scope: { streamTeamId: Option.some(teamId), panePostId: Option.none() },
        }),
      ),
    ),
  createFirst: Effect.fn("ConversationLoopChangesNotification.createFirst")(function* (range) {
    const rendered = yield* renderLoopDigest({
      ...range,
      firstActivityId: range.throughActivityId,
    });

    return yield* Option.match(rendered, {
      onNone: () =>
        new LoopDigestEmptyError({
          teamId: range.teamId,
          throughActivityId: range.throughActivityId,
        }),
      onSome: Effect.succeed,
    });
  }),
  createDigested: Effect.fn("ConversationLoopChangesNotification.createDigested")(function* ({
    current,
    payload: { teamId },
    throughActivityId,
  }) {
    const { afterActivityId } = yield* Schema.decodeUnknown(LoopDigestEpisodeDataSchema)(
      current.data,
    );
    const rendered = yield* renderLoopDigest({
      teamId,
      afterActivityId,
      throughActivityId,
      firstActivityId: current.firstActivityId,
    });

    return Option.getOrUndefined(rendered);
  }),
});
