import type {
  MemberPromiseClosedKind,
  MemberPromiseSource,
  MemberPromiseStatus,
} from "@reintersect/database/zero";
import type { Href } from "expo-router";
import type { PromiseCitedRef } from "@/components/chat/model/promises";
import type { ActivityActorRow } from "./activityEntry";
import type { ActivityPersonView } from "./types";
import { m } from "@reintersect/copy/messages";
import { CIRCLE_AGENT_ACTOR_ID } from "@reintersect/effect/schema";
import { Array, Match, Option, pipe } from "effect";
import { activityPersonOf } from "./activityEntry";

export type ActivityPromiseState = "open" | "done" | "dropped";

interface PromiseCounterpartRow {
  readonly memberId: string;
  readonly member?: ActivityActorRow | null | undefined;
}

export interface ActivityPromiseSource {
  readonly id: string;
  readonly text: string;
  readonly probable: boolean;
  readonly dueAt: number | null;
  readonly ownerMemberId: string;
  readonly status: MemberPromiseStatus;
  readonly statusChangedAt: number | null;
  readonly statusChangedById: string | null;
  readonly closedKind: MemberPromiseClosedKind | null;
  readonly source: MemberPromiseSource;
  readonly dmMessageId: string | null;
  readonly chatMessageId: string | null;
  readonly callId: string | null;
  readonly teamId: string | null;
  readonly postId: string | null;
  readonly pairMemberAId: string | null;
  readonly pairMemberBId: string | null;
  readonly owner?: ActivityActorRow | null | undefined;
  readonly counterparts: ReadonlyArray<PromiseCounterpartRow>;
  readonly team?: { readonly slug: string } | null | undefined;
}

export type ActivityPromiseClosed =
  | { readonly kind: "done"; readonly at: number }
  | {
      readonly kind: "removed";
      readonly at: number;
      readonly reason: MemberPromiseClosedKind | null;
    };

export interface ActivityPromiseView {
  readonly id: string;
  readonly text: string;
  readonly state: ActivityPromiseState;
  readonly mine: boolean;
  readonly dueAt: number | null;
  readonly owner: ActivityPersonView | null;
  readonly to: ReadonlyArray<ActivityPersonView>;
  readonly source: MemberPromiseSource;
  readonly href: Href | null;
  readonly callId: string | null;
  readonly closedByReintersect: ActivityPromiseClosed | null;
  readonly probable: boolean;
  readonly cited: PromiseCitedRef | null;
}

export type PromisePeopleLine =
  | { readonly kind: "to" | "you"; readonly label: string }
  | { readonly kind: "by"; readonly owner: ActivityPersonView; readonly label: string };

const DAY_MS = 86_400_000;

const WEEKDAY_HORIZON_DAYS = 6;

const WEEKDAY_FORMAT = new Intl.DateTimeFormat(undefined, { weekday: "long" });

const DATE_FORMAT = new Intl.DateTimeFormat(undefined, { month: "short", day: "numeric" });

const DATE_YEAR_FORMAT = new Intl.DateTimeFormat(undefined, {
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

const sameYear = (first: number, second: number) =>
  new Date(first).getFullYear() === new Date(second).getFullYear();

const calendarDayLabel = (at: number, now: number) => {
  if (Math.abs(daysFrom(now, at)) <= WEEKDAY_HORIZON_DAYS) return WEEKDAY_FORMAT.format(at);

  return sameYear(at, now) ? DATE_FORMAT.format(at) : DATE_YEAR_FORMAT.format(at);
};

export const isPromisePastDue = (dueAt: number | null, now: number) =>
  dueAt !== null && dueAt < now;

export const promiseDueLabel = (dueAt: number | null, now: number) => {
  if (dueAt === null) return null;

  const past = isPromisePastDue(dueAt, now);
  const days = daysFrom(now, dueAt);

  if (days === 0)
    return past ? m.dm_extras_promise_was_due_today() : m.dm_extras_promise_due_today();
  if (days === 1) return m.dm_extras_promise_due_tomorrow();

  const day = calendarDayLabel(dueAt, now);

  return past ? m.dm_extras_promise_was_due_day({ day }) : m.dm_extras_promise_due_day({ day });
};

export const promiseClosedLabel = (closed: ActivityPromiseClosed) =>
  closed.kind === "done"
    ? m.dm_extras_promise_reintersect_done()
    : m.dm_extras_promise_reintersect_removed();

export const promiseRemovalReason = (reason: MemberPromiseClosedKind | null) =>
  Match.value(reason).pipe(
    Match.when("joke", () => m.dm_extras_promise_why_joke()),
    Match.when("conditional", () => m.dm_extras_promise_why_conditional()),
    Match.when("noise", () => m.dm_extras_promise_why_noise()),
    Match.orElse(() => m.dm_extras_promise_why_not_promise()),
  );

const personOf = (member: ActivityActorRow | null | undefined) =>
  Option.flatMap(Option.fromNullable(member), activityPersonOf);

const partnerOf = ({ pairMemberAId, pairMemberBId }: ActivityPromiseSource, viewerId: string) =>
  pipe(
    Array.findFirst(
      Array.filterMap([pairMemberAId, pairMemberBId], Option.fromNullable),
      (memberId) => memberId !== viewerId,
    ),
    Option.getOrNull,
  );

const sourceHref = (row: ActivityPromiseSource, viewerId: string): Href | null =>
  Match.value(row.source).pipe(
    Match.when("dm", () =>
      pipe(
        Option.all({
          id: Option.fromNullable(partnerOf(row, viewerId)),
          message: Option.fromNullable(row.dmMessageId),
        }),
        Option.map((params): Href => ({ pathname: "/person/[id]", params })),
        Option.getOrNull,
      ),
    ),
    Match.when("circleChat", () =>
      pipe(
        Option.all({
          slug: Option.map(Option.fromNullable(row.team), ({ slug }) => slug),
          message: Option.fromNullable(row.chatMessageId),
        }),
        Option.map((params): Href => ({ pathname: "/circle/[slug]", params })),
        Option.getOrNull,
      ),
    ),
    Match.when("call", () =>
      pipe(
        Option.fromNullable(row.callId),
        Option.map(
          (callId): Href =>
            row.teamId !== null && row.postId !== null
              ? { pathname: "/conversation/[id]", params: { id: row.postId, call: callId } }
              : { pathname: "/call/[callId]/summary", params: { callId } },
        ),
        Option.getOrNull,
      ),
    ),
    Match.exhaustive,
  );

const citedOf = (row: ActivityPromiseSource, viewerId: string): PromiseCitedRef | null => {
  const personId = partnerOf(row, viewerId);

  if (row.source === "dm" && row.dmMessageId !== null && personId !== null) {
    return { source: "dm", messageId: row.dmMessageId, personId };
  }

  return row.source === "circleChat" && row.chatMessageId !== null
    ? { source: "circleChat", messageId: row.chatMessageId }
    : null;
};

const closedByReintersect = (row: ActivityPromiseSource) =>
  pipe(
    Option.fromNullable(row.statusChangedAt),
    Option.filter(
      () =>
        row.statusChangedById === CIRCLE_AGENT_ACTOR_ID &&
        (row.status === "done" || row.status === "dropped"),
    ),
    Option.map(
      (at): ActivityPromiseClosed =>
        row.status === "done"
          ? { kind: "done", at }
          : { kind: "removed", at, reason: row.closedKind },
    ),
    Option.getOrNull,
  );

export const activityPromiseOf = (
  row: ActivityPromiseSource,
  viewerId: string,
): ActivityPromiseView => ({
  id: row.id,
  text: row.text,
  state: row.status === "done" || row.status === "dropped" ? row.status : "open",
  mine: row.ownerMemberId === viewerId,
  dueAt: row.dueAt,
  owner: Option.getOrNull(personOf(row.owner)),
  to: Array.filterMap(row.counterparts, ({ member }) => personOf(member)),
  source: row.source,
  href: sourceHref(row, viewerId),
  callId: row.callId,
  closedByReintersect: closedByReintersect(row),
  probable: row.probable,
  cited: citedOf(row, viewerId),
});

export const promiseRecipients = (people: ReadonlyArray<ActivityPersonView>) => {
  const names = Array.map(people, ({ firstName }) => firstName);

  if ("ListFormat" in Intl) {
    return new Intl.ListFormat(undefined, { style: "long", type: "conjunction" }).format(names);
  }

  return Array.matchRight(names, {
    onEmpty: () => "",
    onNonEmpty: (init, last) => {
      if (init.length === 0) return last;
      if (init.length === 1) return m.activity_names_pair({ first: init.join(""), second: last });

      return m.activity_names_list({ names: init.join(", "), last });
    },
  });
};

export const promisePeopleLine = (view: ActivityPromiseView): PromisePeopleLine | null => {
  if (view.mine && view.to.length > 0) {
    const names = promiseRecipients(view.to);

    return {
      kind: "to",
      label: view.probable
        ? m.activity_promise_probably_to({ names })
        : m.activity_promise_to({ names }),
    };
  }
  if (view.mine) {
    return view.probable ? { kind: "you", label: m.activity_promise_probably_yours() } : null;
  }
  if (view.owner === null) return null;

  const name = view.owner.firstName;

  return {
    kind: "by",
    owner: view.owner,
    label: view.probable
      ? m.activity_promise_probably_by({ name })
      : m.activity_promise_by({ name }),
  };
};
