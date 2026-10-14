import type { EffectToolFn } from "@reintersect/effect/ai";
import { Tool } from "@effect/ai";
import { InvocationStatus } from "@reintersect/effect/ai";
import { AnalyticsService, CurrentUser } from "@reintersect/effect/services";
import {
  FOLLOW_UP_MAX_HORIZON,
  followUpClientMutators,
  followUpId,
} from "@reintersect/zero/mutations";
import { ServerZero } from "@reintersect/zero/server";
import { Clock, Context, Duration, Effect, Either, Option, Schema } from "effect";
import { ToolExecutionFailedError } from "#ai/tools/lib";
import { localTimeLabel, memberTimeZone, parseLocalTime } from "#circleAgent/localTime";

export const REMINDER_MIN_LEAD = Duration.minutes(5);

const UNREADABLE_TIME_MESSAGE =
  "The time could not be read. Pass at as a local date and time like 2026-10-02T09:00.";

const TOO_SOON_MESSAGE =
  "That time is less than 5 minutes away. Pick a time at least 5 minutes from now.";

const TOO_LATE_MESSAGE = "That time is more than a year away. Pick a time within the next year.";

const REMINDER_FAILED_MESSAGE =
  "The reminder could not be set because of an internal error. Say plainly that it is not set.";

export interface DmAgentToolTurnValue {
  readonly sourceMessageId: string;
  readonly timeZone: string | null;
}

export class DmAgentToolTurn extends Context.Tag("@reintersect/background-jobs/DmAgentToolTurn")<
  DmAgentToolTurn,
  DmAgentToolTurnValue
>() {}

export const SetReminder = Tool.make("SetReminder", {
  description:
    "Set a reminder for the person asking, on the message they asked in. Use it only when they ask to be reminded, to follow up later or to come back to this. When it is due it reaches their Activity, and only theirs: the other person in this conversation is not reminded. Your reply must say when the reminder is due. Setting it again replaces the earlier time.",
  parameters: {
    at: Schema.String.annotations({
      description:
        "When to remind them, as a local date and time in the asker's time zone, like 2026-10-02T09:00. It must be at least 5 minutes and at most a year from now.",
    }),
  },
  success: Schema.Struct({
    set: Schema.Literal(true).annotations({ description: "The reminder is set." }),
    at: Schema.String.annotations({
      description: "When the reminder is due, in the asker's time zone. Say this in your reply.",
    }),
  }),
  failure: ToolExecutionFailedError,
  dependencies: [CurrentUser, ServerZero, AnalyticsService, DmAgentToolTurn],
})
  .annotate(Tool.Title, "Set a reminder")
  .annotate(InvocationStatus, { invoking: "Setting a reminder", invoked: "Set a reminder" })
  .annotate(Tool.Readonly, false)
  .annotate(Tool.Destructive, false)
  .annotate(Tool.Idempotent, true)
  .annotate(Tool.OpenWorld, false);

const refused = (message: string) => new ToolExecutionFailedError({ guidance: message, message });

interface ReminderDueOptions {
  readonly at: string;
  readonly timeZone: string | null;
  readonly now: number;
}

export const reminderDue = ({ at, timeZone, now }: ReminderDueOptions) =>
  Option.match(parseLocalTime(at, memberTimeZone(timeZone)), {
    onNone: () => Either.left(UNREADABLE_TIME_MESSAGE),
    onSome: (dueAt) => {
      const lead = dueAt.getTime() - now;

      if (lead < Duration.toMillis(REMINDER_MIN_LEAD)) return Either.left(TOO_SOON_MESSAGE);
      if (lead > Duration.toMillis(FOLLOW_UP_MAX_HORIZON)) return Either.left(TOO_LATE_MESSAGE);

      return Either.right(dueAt);
    },
  });

interface WriteReminderOptions {
  readonly dueAt: Date;
  readonly now: number;
}

const writeReminder = Effect.fn("dmExtras.agent.reminder.write")(function* ({
  dueAt,
  now,
}: WriteReminderOptions) {
  const zero = yield* ServerZero;
  const analytics = yield* AnalyticsService;
  const member = yield* CurrentUser;
  const { sourceMessageId } = yield* DmAgentToolTurn;

  yield* zero.runMutator(followUpClientMutators.set, {
    args: {
      messageKind: "dm",
      messageId: sourceMessageId,
      kind: "remindMe",
      dueAt: dueAt.getTime(),
      setAt: now,
    },
    ctx: member,
  });
  yield* analytics.forSubject(member).capture("follow_up_set", {
    follow_up_id: followUpId(member.memberId, sourceMessageId),
    kind: "remindMe",
    message_kind: "dm",
  });
});

export const SetReminderLive = Effect.fn("dmExtras.agent.SetReminderLive")(function* ({
  at,
}: Tool.Parameters<typeof SetReminder>): EffectToolFn<typeof SetReminder> {
  const { timeZone } = yield* DmAgentToolTurn;

  const now = yield* Clock.currentTimeMillis;
  const due = reminderDue({ at, timeZone, now });

  if (Either.isLeft(due)) return yield* refused(due.left);

  const attempt = yield* writeReminder({ dueAt: due.right, now }).pipe(
    Effect.as(Either.right(due.right)),
    Effect.catchAll((cause) =>
      Effect.logError("A DM agent reminder failed", { cause }).pipe(
        Effect.as(Either.left(REMINDER_FAILED_MESSAGE)),
      ),
    ),
  );

  yield* Effect.annotateCurrentSpan({ "dm_agent.reminder_set": Either.isRight(attempt) });

  return yield* Either.match(attempt, {
    onLeft: (message) => Effect.fail(refused(message)),
    onRight: (dueAt) =>
      Effect.succeed({ set: true as const, at: localTimeLabel(dueAt, memberTimeZone(timeZone)) }),
  });
});
