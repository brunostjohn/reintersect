import { isFutureWithin } from "@reintersect/effect/schema";
import { Duration, Effect, Match, Schema } from "effect";
import { InvalidArgumentException } from "#effect/errors";

export const NotificationMutePresetSchema = Schema.Literal(
  "one_hour",
  "eight_hours",
  "one_day",
  "one_week",
  "indefinite",
);
export type NotificationMutePreset = typeof NotificationMutePresetSchema.Type;
type NotificationTimedMutePreset = Exclude<NotificationMutePreset, "indefinite">;

export const NotificationMuteUntilSchema = Schema.Struct({
  preset: Schema.Literal("custom"),
  until: Schema.Int,
});

export const NotificationMuteOnChoiceSchema = Schema.Union(
  Schema.Struct({ preset: NotificationMutePresetSchema }),
  NotificationMuteUntilSchema,
);
export type NotificationMuteOnChoice = typeof NotificationMuteOnChoiceSchema.Type;

export const NotificationMuteChoiceSchema = Schema.Union(
  Schema.Struct({ preset: Schema.Null }),
  NotificationMuteOnChoiceSchema,
);
export type NotificationMuteChoice = typeof NotificationMuteChoiceSchema.Type;

export const NOTIFICATION_MUTE_MAX_HORIZON = Duration.days(30);

const NOTIFICATION_MUTE_DURATIONS = {
  one_hour: Duration.hours(1),
  eight_hours: Duration.hours(8),
  one_day: Duration.days(1),
  one_week: Duration.days(7),
} as const satisfies Record<NotificationTimedMutePreset, Duration.Duration>;

interface ResolveNotificationMuteOptions {
  readonly choice: NotificationMuteChoice;
  readonly now: number;
}

export const resolveNotificationMute = ({ choice, now }: ResolveNotificationMuteOptions) =>
  Match.value(choice).pipe(
    Match.when({ preset: "custom" }, ({ until }) =>
      Effect.if(isFutureWithin({ until, now, max: NOTIFICATION_MUTE_MAX_HORIZON }), {
        onTrue: () => Effect.succeed({ notificationsMutedAt: now, notificationsMutedUntil: until }),
        onFalse: () =>
          Effect.fail(
            new InvalidArgumentException({
              message: "A timed mute needs a time in the next 30 days",
              argumentName: "until",
            }),
          ),
      }),
    ),
    Match.orElse(({ preset }) =>
      Match.value(preset).pipe(
        Match.when(null, () => ({ notificationsMutedAt: null, notificationsMutedUntil: null })),
        Match.when("indefinite", () => ({
          notificationsMutedAt: now,
          notificationsMutedUntil: null,
        })),
        Match.orElse((timedPreset) => ({
          notificationsMutedAt: now,
          notificationsMutedUntil:
            now + Duration.toMillis(NOTIFICATION_MUTE_DURATIONS[timedPreset]),
        })),
        Effect.succeed,
      ),
    ),
  );
