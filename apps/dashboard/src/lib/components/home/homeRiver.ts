import type { ActivityEntry } from "$lib/components/activity/types";
import type { HomeCircleRef } from "./homeLines";
import { Array, Duration, Number as Num, Option, Order, pipe } from "effect";

export const HOME_NOW_WINDOW = Duration.hours(1);

export type HomeRiverGroupId = "now" | "earlier";

export interface HomeRiverGroup {
  readonly id: HomeRiverGroupId;
  readonly entries: ReadonlyArray<ActivityEntry>;
}

export const riverGroupsOf = (
  entries: ReadonlyArray<ActivityEntry>,
  now: number,
): ReadonlyArray<HomeRiverGroup> => {
  const cutoff = now - Duration.toMillis(HOME_NOW_WINDOW);
  const [earlier, recent] = Array.partition(entries, ({ lastEventAt }) => lastEventAt >= cutoff);
  const groups: ReadonlyArray<HomeRiverGroup> = [
    { id: "now", entries: recent },
    { id: "earlier", entries: earlier },
  ];

  return Array.filter(groups, (group) => Array.isNonEmptyReadonlyArray(group.entries));
};

interface AroundAppStreamRow {
  readonly conversations: ReadonlyArray<unknown>;
}

interface AroundTeamRow extends HomeCircleRef {
  readonly streamEntries: ReadonlyArray<unknown>;
  readonly appStreams: ReadonlyArray<AroundAppStreamRow>;
}

export interface AroundCircleRow {
  readonly team?: AroundTeamRow | null;
}

export interface HomeAroundCircle {
  readonly circle: HomeCircleRef;
  readonly messages: number;
  readonly appUpdates: number;
}

const byMessages = Order.reverse(
  Order.mapInput(Num.Order, (around: HomeAroundCircle) => around.messages + around.appUpdates),
);

export const aroundCirclesOf = (rows: ReadonlyArray<AroundCircleRow>) =>
  pipe(
    Array.filterMap(rows, ({ team }) =>
      pipe(
        Option.fromNullable(team),
        Option.map(
          ({ id, name, emoji, slug, streamEntries, appStreams }): HomeAroundCircle => ({
            circle: { id, name, emoji, slug },
            messages: streamEntries.length,
            appUpdates: Num.sumAll(
              Array.map(appStreams, ({ conversations }) => conversations.length),
            ),
          }),
        ),
        Option.filter(({ messages, appUpdates }) => messages + appUpdates > 0),
      ),
    ),
    Array.sort(byMessages),
  );

export const aroundView = ({
  messages,
  appUpdates,
}: Pick<HomeAroundCircle, "messages" | "appUpdates">) =>
  messages === 0 && appUpdates > 0 ? "apps" : "chat";

export const awayHoursOf = ({ startedAt, endedAt }: { startedAt: number; endedAt: number }) =>
  Math.max(0, Math.round((endedAt - startedAt) / Duration.toMillis(Duration.hours(1))));

const TIME = new Intl.DateTimeFormat("en-US", { hour: "numeric", minute: "2-digit" });

const WEEKDAY_TIME = new Intl.DateTimeFormat("en-US", {
  weekday: "long",
  hour: "numeric",
  minute: "2-digit",
});

const DATE = new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric" });

const WEEK = Duration.toMillis(Duration.days(6));

const sameDay = (left: number, right: number) =>
  new Date(left).toDateString() === new Date(right).toDateString();

export const homeTimeLabel = (at: number, now: number) => {
  if (sameDay(at, now)) return TIME.format(at);
  if (now - at < WEEK) return WEEKDAY_TIME.format(at);

  return DATE.format(at);
};

export interface HeldRiver {
  readonly since: number;
  readonly ids: ReadonlySet<string>;
}

export interface HoldRiverOptions<TRow extends { readonly id: string }> {
  readonly held: HeldRiver | null;
  readonly since: number;
  readonly rows: ReadonlyArray<TRow>;
  readonly complete: boolean;
}

export const holdRiverRows = <TRow extends { readonly id: string }>({
  held,
  since,
  rows,
  complete,
}: HoldRiverOptions<TRow>) => {
  if (held?.since === since) {
    return { held, rows: rows.filter(({ id }) => held.ids.has(id)) };
  }
  if (!complete) return { held, rows };

  return { held: { since, ids: new Set(rows.map(({ id }) => id)) }, rows };
};
