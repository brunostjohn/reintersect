import type { CircleSignal } from "./circleSignals";
import { isEveryoneCircle } from "@reintersect/effect/schema";
import { Array, Duration, Option, Order } from "effect";

export const CIRCLE_ACTIVE_LIMIT = 7;
export const CIRCLE_EXTERNAL_LIMIT = 5;
export const CIRCLE_FADE_AFTER = Duration.days(30);

type Signal = CircleSignal;

export const needsYou = (signal: Signal) =>
  !signal.muted && (signal.waitingCount > 0 || signal.mentionCount > 0);

const needsYouAt = (signal: Signal) => Math.max(signal.waitingAt ?? 0, signal.mentionAt ?? 0);

const touchedAt = (signal: Signal) =>
  Math.max(signal.lastVisitedAt ?? signal.joinedAt, signal.mentionAt ?? 0);

export const isPinned = (signal: Signal) => signal.pinPosition !== null;

export const isFaded = (signal: Signal, now: number) =>
  !(isPinned(signal) || needsYou(signal)) &&
  now - touchedAt(signal) > Duration.toMillis(CIRCLE_FADE_AFTER);

const activeTier = (signal: Signal) => {
  if (!signal.muted && signal.waitingCount > 0) return { tier: 0, at: signal.waitingAt ?? 0 };
  if (!signal.muted && signal.mentionCount > 0) return { tier: 1, at: signal.mentionAt ?? 0 };

  return { tier: 2, at: signal.lastVisitedAt ?? 0 };
};

const BY_NAME = Order.mapInput(Order.string, ({ team }: Signal) => team.name.toLowerCase());
const BY_ACTIVITY = Order.reverse(
  Order.mapInput(Order.number, ({ lastActivityAt }: Signal) => lastActivityAt ?? 0),
);

export const ACTIVE_ORDER = Order.combineAll<Signal>([
  Order.mapInput(Order.number, (signal: Signal) => activeTier(signal).tier),
  Order.reverse(Order.mapInput(Order.number, (signal: Signal) => activeTier(signal).at)),
  BY_ACTIVITY,
  BY_NAME,
]);

export const PIN_ORDER = Order.mapInput(
  Order.string,
  ({ pinPosition }: Signal) => pinPosition ?? "",
);
export const NEEDS_YOU_ORDER = Order.combine(
  Order.reverse(Order.mapInput(Order.number, needsYouAt)),
  BY_NAME,
);
export const ACTIVITY_ORDER = Order.combine(BY_ACTIVITY, BY_NAME);

interface CarryOptions<S extends Signal> {
  readonly listed: ReadonlyArray<S>;
  readonly pool: ReadonlyArray<S>;
  readonly currentTeamId: string | undefined;
}

const carryCurrent = <S extends Signal>({ listed, pool, currentTeamId }: CarryOptions<S>) =>
  Option.match(
    Array.findFirst(pool, ({ teamId }) => teamId === currentTeamId),
    {
      onNone: () => listed,
      onSome: (current) =>
        Array.some(listed, ({ teamId }) => teamId === current.teamId)
          ? listed
          : Array.prepend(listed, current),
    },
  );

const isNews = (signal: Signal) => !signal.muted && (signal.hasNew || needsYou(signal));

const activePool = <S extends Signal>(signals: ReadonlyArray<S>) =>
  Array.filter(
    signals,
    (signal) => !(signal.team.external || isPinned(signal)) && (signal.joined || needsYou(signal)),
  );

export interface HiddenNewsOptions<S extends Signal> {
  readonly signals: ReadonlyArray<S>;
  readonly shownTeamIds: ReadonlyArray<string>;
  readonly external: boolean;
}

export const hasHiddenNews = <S extends Signal>({
  signals,
  shownTeamIds,
  external,
}: HiddenNewsOptions<S>) =>
  Array.some(
    external
      ? Array.filter(signals, (signal) => signal.team.external && !isPinned(signal))
      : activePool(signals),
    (signal) => !Array.contains(shownTeamIds, signal.teamId) && isNews(signal),
  );

export interface SidebarCirclesOptions<S extends Signal> {
  readonly signals: ReadonlyArray<S>;
  readonly now: number;
  readonly currentTeamId: string | undefined;
  readonly activeHidden: boolean;
}

export const sidebarCircles = <S extends Signal>({
  signals,
  now,
  currentTeamId,
  activeHidden,
}: SidebarCirclesOptions<S>) => {
  const internal = Array.filter(signals, ({ team }) => !team.external);
  const pinned = Array.sort(Array.filter(internal, isPinned), PIN_ORDER);
  const pool = activePool(signals);
  const fits = pool.length <= CIRCLE_ACTIVE_LIMIT;
  const ranked = fits
    ? Array.sort(pool, ACTIVE_ORDER)
    : Array.take(
        Array.sort(
          Array.filter(
            pool,
            (signal) => needsYou(signal) || !(signal.muted || isFaded(signal, now)),
          ),
          ACTIVE_ORDER,
        ),
        CIRCLE_ACTIVE_LIMIT,
      );
  const active = carryCurrent({
    listed: activeHidden ? [] : ranked,
    pool: Array.filter(internal, (signal) => !isPinned(signal)),
    currentTeamId,
  });
  return {
    pinned,
    active,
    hiddenHasNew: hasHiddenNews({
      signals,
      shownTeamIds: Array.map(active, ({ teamId }) => teamId),
      external: false,
    }),
  };
};

export interface SidebarExternalOptions<S extends Signal> {
  readonly signals: ReadonlyArray<S>;
  readonly currentTeamId: string | undefined;
}

export const sidebarExternal = <S extends Signal>({
  signals,
  currentTeamId,
}: SidebarExternalOptions<S>) => {
  const pinned = Array.sort(
    Array.filter(signals, (signal) => signal.team.external && isPinned(signal)),
    PIN_ORDER,
  );
  const pool = Array.sort(
    Array.filter(signals, (signal) => signal.team.external && !isPinned(signal)),
    ACTIVITY_ORDER,
  );
  const top = carryCurrent({
    listed: Array.take(pool, CIRCLE_EXTERNAL_LIMIT),
    pool,
    currentTeamId,
  });
  const shownTeamIds = Array.map(top, ({ teamId }) => teamId);

  return {
    pinned,
    top,
    seeAll: Array.some(pool, ({ teamId }) => !Array.contains(shownTeamIds, teamId)),
    hiddenHasNew: hasHiddenNews({ signals, shownTeamIds, external: true }),
  };
};

export const isPeekable = (signal: Signal) =>
  !(signal.joined || signal.team.external) && signal.team.visibility === "public";

export const peeksNeedingYou = (signals: ReadonlyArray<Signal>) =>
  Array.sort(
    Array.filterMap(signals, (signal) =>
      isPeekable(signal) && needsYou(signal) ? Option.some(signal.teamId) : Option.none(),
    ),
    Order.string,
  );

export const joinedNothing = (signals: ReadonlyArray<Signal>) =>
  !Array.some(
    signals,
    (signal) =>
      !signal.team.external &&
      (isPinned(signal) || (signal.joined && !isEveryoneCircle(signal.team))),
  );

export interface SidebarPeeksOptions<S extends Signal> {
  readonly signals: ReadonlyArray<S>;
  readonly currentTeamId: string | undefined;
  readonly order: Order.Order<S>;
}

export const sidebarPeeks = <S extends Signal>({
  signals,
  currentTeamId,
  order,
}: SidebarPeeksOptions<S>) => {
  const pool = Array.sort(
    Array.filter(signals, isPeekable),
    Order.combine(Order.reverse(Order.mapInput(Order.boolean, needsYou)), order),
  );

  return carryCurrent({ listed: Array.take(pool, CIRCLE_ACTIVE_LIMIT), pool, currentTeamId });
};

export type CircleSectionKey = "needsYou" | "active" | "quiet" | "external" | "discover";

export interface CircleSection<S extends Signal> {
  readonly key: CircleSectionKey;
  readonly signals: ReadonlyArray<S>;
}

export interface CirclesAllSectionsOptions<S extends Signal> {
  readonly signals: ReadonlyArray<S>;
  readonly now: number;
  readonly externalOnly: boolean;
}

const sectionOf = (signal: Signal, now: number): CircleSectionKey => {
  if (needsYou(signal)) return "needsYou";
  if (signal.team.external) return "external";
  if (!signal.joined && signal.team.visibility === "public") return "discover";
  if (signal.muted || isFaded(signal, now)) return "quiet";

  return "active";
};

const SECTION_KEYS: ReadonlyArray<CircleSectionKey> = ["needsYou", "active", "quiet", "external"];

export const circlesAllSections = <S extends Signal>({
  signals,
  now,
  externalOnly,
}: CirclesAllSectionsOptions<S>): ReadonlyArray<CircleSection<S>> => {
  if (externalOnly) {
    const external = Array.sort(
      Array.filter(signals, ({ team }) => team.external),
      ACTIVITY_ORDER,
    );

    return Array.isNonEmptyReadonlyArray(external) ? [{ key: "external", signals: external }] : [];
  }

  const grouped = Array.groupBy(signals, (signal) => sectionOf(signal, now));
  const orderFor = (key: CircleSectionKey): Order.Order<S> => {
    if (key === "needsYou") return NEEDS_YOU_ORDER;
    if (key === "active") return ACTIVE_ORDER;

    return ACTIVITY_ORDER;
  };

  return Array.filterMap(SECTION_KEYS, (key) =>
    Option.map(Option.fromNullable(grouped[key]), (members) => ({
      key,
      signals: Array.sort(members, orderFor(key)),
    })),
  );
};
