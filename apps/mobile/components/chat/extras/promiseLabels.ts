import type { MemberPromiseClosedKind } from "@reintersect/database/zero";
import type { ChatPromise, PromiseMachineChange } from "@/components/chat/model/promises";
import { m } from "@reintersect/copy/messages";
import { Match } from "effect";
import { closedChangeOf } from "./promiseMachine";
import { calendarDayLabel, relativeDay } from "./relativeDays";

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
