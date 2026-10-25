import type { MemberPromiseClosedKind } from "@reintersect/database/zero";
import type { MemberSource } from "$lib/components/circleChat/rowSources";
import type { PromiseMachineChange, PromiseMachineSource } from "./promiseMachine";
import { m } from "@reintersect/copy/messages";
import { Array, Duration, Match, Option, Order, Record } from "effect";
import { memberAuthor } from "$lib/components/circleChat/rowLabels";
import { canReopenPromise, closedChangeOf, promiseMachineChange } from "./promiseMachine";

export type PromiseState = "open" | "done" | "dropped";

export type PromiseMessageKey = "dmMessageId" | "chatMessageId";

export interface PromiseSource extends PromiseMachineSource {
  readonly id: string;
  readonly text: string;
  readonly probable: boolean;
  readonly owner?: MemberSource | null | undefined;
}

export interface ChatPromise {
  readonly id: string;
  readonly messageId: string;
  readonly text: string;
  readonly dueAt: number | null;
  readonly ownerName: string;
  readonly own: boolean;
  readonly state: PromiseState;
  readonly machine: PromiseMachineChange | null;
  readonly canReopen: boolean;
  readonly probable: boolean;
}

export type RelativeDay =
  | { readonly kind: "today" }
  | { readonly kind: "tomorrow" }
  | { readonly kind: "day"; readonly label: string };

export type ChatPromiseLookup = ReadonlyMap<string, ReadonlyArray<ChatPromise>>;

const DAY_MS = 86_400_000;

const WEEKDAY_HORIZON_DAYS = 6;

export const REINTERSECT_CLOSED_WINDOW = Duration.days(7);

const PROMISE_LOCALE = "en-US";

const WEEKDAY_FORMAT = new Intl.DateTimeFormat(PROMISE_LOCALE, { weekday: "long" });

const DATE_FORMAT = new Intl.DateTimeFormat(PROMISE_LOCALE, { month: "short", day: "numeric" });

const DATE_YEAR_FORMAT = new Intl.DateTimeFormat(PROMISE_LOCALE, {
  month: "short",
  day: "numeric",
  year: "numeric",
});

const localDayStart = (at: number) => {
  const date = new Date(at);

  return new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime();
};

const daysFrom = (now: number, at: number) =>
  Math.round((localDayStart(at) - localDayStart(now)) / DAY_MS);

export const reintersectClosedSince = (now: number) =>
  localDayStart(now) - Duration.toMillis(REINTERSECT_CLOSED_WINDOW);

const sameYear = (first: number, second: number) =>
  new Date(first).getFullYear() === new Date(second).getFullYear();

interface DayOptions {
  readonly at: number;
  readonly now: number;
}

export const calendarDayLabel = ({ at, now }: DayOptions) => {
  if (Math.abs(daysFrom(now, at)) <= WEEKDAY_HORIZON_DAYS) return WEEKDAY_FORMAT.format(at);

  return sameYear(at, now) ? DATE_FORMAT.format(at) : DATE_YEAR_FORMAT.format(at);
};

export const relativeDay = ({ at, now }: DayOptions): RelativeDay => {
  const days = daysFrom(now, at);
  if (days === 0) return { kind: "today" };
  if (days === 1) return { kind: "tomorrow" };

  return { kind: "day", label: calendarDayLabel({ at, now }) };
};

interface DuePhrases {
  readonly dueToday: () => string;
  readonly dueTomorrow: () => string;
  readonly dueDay: (day: string) => string;
  readonly wasDueToday: () => string;
  readonly wasDueDay: (day: string) => string;
}

const PLAIN_PHRASES: DuePhrases = {
  dueToday: () => m.dm_extras_promise_due_today(),
  dueTomorrow: () => m.dm_extras_promise_due_tomorrow(),
  dueDay: (day) => m.dm_extras_promise_due_day({ day }),
  wasDueToday: () => m.dm_extras_promise_was_due_today(),
  wasDueDay: (day) => m.dm_extras_promise_was_due_day({ day }),
};

const OWN_PHRASES: DuePhrases = {
  dueToday: () => m.dm_extras_promise_own_due_today(),
  dueTomorrow: () => m.dm_extras_promise_own_due_tomorrow(),
  dueDay: (day) => m.dm_extras_promise_own_due_day({ day }),
  wasDueToday: () => m.dm_extras_promise_own_was_due_today(),
  wasDueDay: (day) => m.dm_extras_promise_own_was_due_day({ day }),
};

const otherPhrases = (name: string): DuePhrases => ({
  dueToday: () => m.dm_extras_promise_other_due_today({ name }),
  dueTomorrow: () => m.dm_extras_promise_other_due_tomorrow({ name }),
  dueDay: (day) => m.dm_extras_promise_other_due_day({ name, day }),
  wasDueToday: () => m.dm_extras_promise_other_was_due_today({ name }),
  wasDueDay: (day) => m.dm_extras_promise_other_was_due_day({ name, day }),
});

export const isPromisePastDue = (dueAt: number | null, now: number) =>
  dueAt !== null && dueAt < now;

interface DuePhraseOptions {
  readonly dueAt: number;
  readonly now: number;
  readonly phrases: DuePhrases;
}

const duePhrase = ({ dueAt, now, phrases }: DuePhraseOptions) => {
  const past = isPromisePastDue(dueAt, now);

  return Match.value(relativeDay({ at: dueAt, now })).pipe(
    Match.discriminatorsExhaustive("kind")({
      today: () => (past ? phrases.wasDueToday() : phrases.dueToday()),
      tomorrow: () => phrases.dueTomorrow(),
      day: ({ label }) => (past ? phrases.wasDueDay(label) : phrases.dueDay(label)),
    }),
  );
};

export const promiseDueLabel = (dueAt: number | null, now: number) =>
  dueAt === null ? null : duePhrase({ dueAt, now, phrases: PLAIN_PHRASES });

const chatPromise = (source: PromiseSource, messageId: string, viewerId: string): ChatPromise => {
  const owner = memberAuthor(source.owner, { memberId: source.ownerMemberId, viewerId });

  return {
    id: source.id,
    messageId,
    text: source.text,
    dueAt: source.dueAt,
    ownerName: owner.shortName,
    own: source.ownerMemberId === viewerId,
    state: source.status === "done" || source.status === "dropped" ? source.status : "open",
    machine: promiseMachineChange(source, viewerId),
    canReopen: canReopenPromise(source, viewerId),
    probable: source.probable,
  };
};

interface PromiseLookupOptions {
  readonly rows: ReadonlyArray<PromiseSource>;
  readonly key: PromiseMessageKey;
  readonly viewerId: string;
}

export const chatPromises = ({ rows, key, viewerId }: PromiseLookupOptions) =>
  Array.filterMap(rows, (row) =>
    Option.map(Option.fromNullable(row[key]), (messageId) => chatPromise(row, messageId, viewerId)),
  );

const IN_LINE_ORDER = Order.combine(
  Order.mapInput(Order.number, ({ dueAt }: ChatPromise) => dueAt ?? Number.POSITIVE_INFINITY),
  Order.mapInput(Order.string, ({ id }: ChatPromise) => id),
);

const groupByMessage = (promises: ReadonlyArray<ChatPromise>): ChatPromiseLookup =>
  new Map(
    Record.toEntries(
      Array.groupBy(Array.sort(promises, IN_LINE_ORDER), ({ messageId }) => messageId),
    ),
  );

export const promisesByMessage = (options: PromiseLookupOptions) =>
  groupByMessage(chatPromises(options));

export const withClosedPromises = (
  open: ChatPromiseLookup,
  closed: ReadonlyArray<ChatPromise>,
): ChatPromiseLookup => {
  if (closed.length === 0) return open;

  const shown = Array.dedupeWith(closed, (first, second) => first.id === second.id);
  const closedIds = new Set(Array.map(shown, ({ id }) => id));
  const stillOpen = Array.filter(
    Array.flatten(Array.fromIterable(open.values())),
    ({ id }) => !closedIds.has(id),
  );

  return groupByMessage([...stillOpen, ...shown]);
};

interface MovedLabelOptions {
  readonly fromDueAt: number | null;
  readonly dueAt: number | null;
  readonly now: number;
}

const movedLabel = ({ fromDueAt, dueAt, now }: MovedLabelOptions) => {
  if (fromDueAt === null) return m.dm_extras_promise_moved_dated();

  const day = calendarDayLabel({ at: fromDueAt, now });

  return dueAt === null
    ? m.dm_extras_promise_moved_undated({ day })
    : m.dm_extras_promise_moved_from({ day });
};

interface MachineLabelOptions {
  readonly change: PromiseMachineChange;
  readonly dueAt: number | null;
  readonly now: number;
}

export const promiseMachineLabel = ({ change, dueAt, now }: MachineLabelOptions) =>
  Match.value(change).pipe(
    Match.discriminatorsExhaustive("kind")({
      done: () => m.dm_extras_promise_reintersect_done(),
      removed: () => m.dm_extras_promise_reintersect_removed(),
      moved: ({ fromDueAt }) => movedLabel({ fromDueAt, dueAt, now }),
    }),
  );

const removalReason = (reason: MemberPromiseClosedKind) =>
  Match.value(reason).pipe(
    Match.when("joke", () => m.dm_extras_promise_why_joke()),
    Match.when("conditional", () => m.dm_extras_promise_why_conditional()),
    Match.when("noise", () => m.dm_extras_promise_why_noise()),
    Match.exhaustive,
  );

export const promiseRemovalReason = (reason: MemberPromiseClosedKind | null) =>
  reason === null ? m.dm_extras_promise_why_not_promise() : removalReason(reason);

type PromiseOwner = Pick<ChatPromise, "own" | "ownerName" | "probable">;

const openLabel = ({ own, ownerName, probable }: PromiseOwner) => {
  if (probable) {
    return own
      ? m.dm_extras_promise_probably_own_open()
      : m.dm_extras_promise_probably_other_open({ name: ownerName });
  }

  return own ? m.dm_extras_promise_own_open() : m.dm_extras_promise_other_open({ name: ownerName });
};

const ownerPhrases = ({ own, ownerName, probable }: PromiseOwner) => {
  if (!probable) return own ? OWN_PHRASES : otherPhrases(ownerName);

  return otherPhrases(
    own
      ? m.dm_extras_promise_probably_you()
      : m.dm_extras_promise_probably_name({ name: ownerName }),
  );
};

export const promiseLabel = (promise: ChatPromise, now: number) => {
  const { dueAt, state, machine } = promise;
  const closed = closedChangeOf(machine);

  if (closed !== null) return promiseMachineLabel({ change: closed, dueAt, now });
  if (state === "done") return m.dm_extras_promise_done();
  if (state === "dropped") return m.dm_extras_promise_dropped();
  if (dueAt === null) return openLabel(promise);

  return duePhrase({ dueAt, now, phrases: ownerPhrases(promise) });
};

export const isPromiseOverdue = ({ dueAt, state }: ChatPromise, now: number) =>
  state === "open" && isPromisePastDue(dueAt, now);
