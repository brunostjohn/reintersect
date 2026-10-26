import { m } from "@reintersect/copy/messages";
import { DateTime, Effect, Option, pipe, Schema } from "effect";
import { promiseDueSignals } from "#activity/signals/dmExtras";
import { createNotification } from "#lib/notifications/index";
import { PromiseActivitySource } from "#notifications/activitySources";

export const PROMISE_DUE_NOTIFICATION = "promise-due";

const PROMISE_TAGS = ["promises"];

interface ScheduledPromise {
  readonly promiseId: string;
  readonly dueAt: number;
}

const loadOpenPromise = Effect.fn("PromiseDueNotification.loadOpenPromise")(function* ({
  promiseId,
  dueAt,
}: ScheduledPromise) {
  const source = yield* Effect.serviceOption(PromiseActivitySource);

  const promise = yield* Option.match(source, {
    onNone: () => Effect.succeedNone,
    onSome: ({ load }) => load(promiseId),
  });

  return Option.filter(
    promise,
    (current) => current.status === "open" && current.dueAt.getTime() === dueAt,
  );
});

interface FormatDueOptions {
  readonly dueAt: Date;
  readonly timeZone: string | null;
}

const formatDue = ({ dueAt, timeZone }: FormatDueOptions) =>
  pipe(
    Option.fromNullable(timeZone),
    Option.flatMap((zone) => DateTime.makeZoned(dueAt, { timeZone: zone })),
    Option.getOrElse(() => DateTime.unsafeMakeZoned(dueAt, { timeZone: "UTC" })),
    DateTime.format({ weekday: "long", month: "short", day: "numeric", locale: "en-US" }),
  );

export const PromiseDueNotification = createNotification({
  id: PROMISE_DUE_NOTIFICATION,
  activity: promiseDueSignals,
  payload: Schema.Struct({
    promiseId: Schema.String,
    overdue: Schema.Boolean,
    dueAt: Schema.Number,
  }),
  membersToNotify: Effect.fn("PromiseDueNotification.membersToNotify")(function* (scheduled) {
    const promise = yield* loadOpenPromise(scheduled);

    return Option.match(promise, {
      onNone: () => [],
      onSome: ({ ownerMemberId }) => [ownerMemberId],
    });
  }),
  create: Effect.fn("PromiseDueNotification.create")(function* (scheduled) {
    const promise = yield* loadOpenPromise(scheduled);
    if (Option.isNone(promise)) return undefined;

    const { promiseId, overdue } = scheduled;

    const { text, dueAt, timeZone, redirectUrl } = promise.value;
    const due = formatDue({ dueAt, timeZone });

    return {
      tags: PROMISE_TAGS,
      deleteKeys: [],
      readKeys: [],
      subject: overdue
        ? m.activity_notify_promise_overdue_subject({ due })
        : m.activity_notify_promise_due_subject({ due }),
      body: text,
      redirectUrl,
      data: { promiseId, overdue, workflow: PROMISE_DUE_NOTIFICATION, tags: PROMISE_TAGS },
    };
  }),
});
