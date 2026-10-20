import type { PersonSignal } from "./personSignals";
import { Array, Duration, Option, Order } from "effect";

export const PEOPLE_ACTIVE_LIMIT = 5;
export const PEOPLE_ACTIVE_MIN = 3;
export const PEOPLE_SHOW_ALL_MAX = 8;
export const PEOPLE_FADE_AFTER = Duration.days(30);

type Signal = PersonSignal;

export const isUnread = (signal: Signal) => signal.unreadCount > 0 || signal.markedUnread;

export const needsYou = (signal: Signal) =>
  !signal.muted && (isUnread(signal) || signal.waitingOnYou || signal.duePromise !== null);

export const isPinned = (signal: Signal) => signal.pinPosition !== null;

export const isFaded = (signal: Signal, now: number) =>
  !needsYou(signal) &&
  (signal.touchedAt === null || now - signal.touchedAt > Duration.toMillis(PEOPLE_FADE_AFTER));

const activeTier = (signal: Signal) => {
  if (!signal.muted && isUnread(signal)) {
    return { tier: 0, at: signal.incomingAt ?? signal.touchedAt ?? 0 };
  }
  if (!signal.muted && signal.waitingOnYou) return { tier: 1, at: signal.waitingAt ?? 0 };
  if (!signal.muted && signal.duePromise !== null) return { tier: 2, at: -signal.duePromise.dueAt };

  return { tier: 3, at: signal.touchedAt ?? 0 };
};

const BY_NAME = Order.mapInput(Order.string, ({ name }: Signal) => name.toLowerCase());
const BY_TOUCHED = Order.reverse(
  Order.mapInput(Order.number, ({ touchedAt }: Signal) => touchedAt ?? 0),
);

const BY_TIER = Order.combineAll<Signal>([
  Order.mapInput(Order.number, (signal: Signal) => activeTier(signal).tier),
  Order.reverse(Order.mapInput(Order.number, (signal: Signal) => activeTier(signal).at)),
  BY_TOUCHED,
]);

export const ACTIVE_ORDER = Order.combine(BY_TIER, BY_NAME);

export const FILL_ORDER = Order.combineAll<Signal>([
  Order.reverse(Order.mapInput(Order.number, ({ coActiveAt }: Signal) => coActiveAt ?? 0)),
  Order.reverse(Order.mapInput(Order.number, ({ joinedAt }: Signal) => joinedAt)),
  BY_NAME,
]);

const BY_MESSAGE = Order.reverse(
  Order.mapInput(Order.number, ({ lastMessage }: Signal) => lastMessage?.message.createdAt ?? 0),
);

const SIDEBAR_ORDER = Order.combine(BY_MESSAGE, FILL_ORDER);

export const PIN_ORDER = Order.mapInput(
  Order.string,
  ({ pinPosition }: Signal) => pinPosition ?? "",
);

export const RECENT_ORDER = Order.combine(BY_TOUCHED, BY_NAME);

interface CarryOptions<S extends Signal> {
  readonly listed: ReadonlyArray<S>;
  readonly pool: ReadonlyArray<S>;
  readonly currentPersonId: string | undefined;
}

const carryCurrent = <S extends Signal>({ listed, pool, currentPersonId }: CarryOptions<S>) =>
  Option.match(
    Array.findFirst(pool, ({ personId }) => personId === currentPersonId),
    {
      onNone: () => listed,
      onSome: (current) =>
        Array.some(listed, ({ personId }) => personId === current.personId)
          ? listed
          : Array.prepend(listed, current),
    },
  );

const isActiveCandidate = (signal: Signal, now: number) =>
  !signal.muted &&
  signal.lastMessage !== null &&
  now - signal.lastMessage.message.createdAt <= Duration.toMillis(PEOPLE_FADE_AFTER);

interface ActiveOptions<S extends Signal> {
  readonly unpinned: ReadonlyArray<S>;
  readonly now: number;
}

const rankedWithFill = <S extends Signal>({ unpinned, now }: ActiveOptions<S>) => {
  const ranked = Array.take(
    Array.sort(
      Array.filter(unpinned, (signal) => isActiveCandidate(signal, now)),
      SIDEBAR_ORDER,
    ),
    PEOPLE_ACTIVE_LIMIT,
  );

  if (ranked.length >= PEOPLE_ACTIVE_MIN) return ranked;

  const fill = Array.sort(
    Array.filter(
      unpinned,
      (signal) =>
        !(signal.muted || Array.some(ranked, ({ personId }) => personId === signal.personId)),
    ),
    FILL_ORDER,
  );

  return Array.appendAll(ranked, Array.take(fill, PEOPLE_ACTIVE_MIN - ranked.length));
};

export interface HiddenNewsOptions<S extends Signal> {
  readonly signals: ReadonlyArray<S>;
  readonly shownIds: ReadonlyArray<string>;
}

export const hasHiddenNews = <S extends Signal>({ signals, shownIds }: HiddenNewsOptions<S>) =>
  Array.some(
    signals,
    (signal) =>
      !(isPinned(signal) || Array.contains(shownIds, signal.personId)) && needsYou(signal),
  );

export interface SidebarPeopleOptions<S extends Signal> {
  readonly signals: ReadonlyArray<S>;
  readonly now: number;
  readonly currentPersonId: string | undefined;
}

export const sidebarPeople = <S extends Signal>({
  signals,
  now,
  currentPersonId,
}: SidebarPeopleOptions<S>) => {
  const pinned = Array.sort(Array.filter(signals, isPinned), PIN_ORDER);
  const unpinned = Array.filter(signals, (signal) => !isPinned(signal));
  const showAll = signals.length <= PEOPLE_SHOW_ALL_MAX;
  const listed = showAll ? Array.sort(unpinned, SIDEBAR_ORDER) : rankedWithFill({ unpinned, now });
  const active = carryCurrent({ listed, pool: unpinned, currentPersonId });

  return {
    pinned,
    active,
    showAll,
    hiddenHasNew: hasHiddenNews({
      signals,
      shownIds: Array.map(active, ({ personId }) => personId),
    }),
  };
};

export type PeopleSectionKey = "needsYou" | "recent" | "quiet" | "everyone";

export type HistorySectionKey = Exclude<PeopleSectionKey, "everyone">;

export interface PeopleSection<S extends Signal> {
  readonly key: HistorySectionKey;
  readonly signals: ReadonlyArray<S>;
}

export interface PeopleAllSectionsOptions<S extends Signal> {
  readonly signals: ReadonlyArray<S>;
  readonly now: number;
}

const historySectionOf = (signal: Signal, now: number): Option.Option<HistorySectionKey> => {
  if (needsYou(signal)) return Option.some("needsYou");
  if (signal.touchedAt === null) return Option.none();

  return Option.some(signal.muted || isFaded(signal, now) ? "quiet" : "recent");
};

const HISTORY_SECTIONS: ReadonlyArray<HistorySectionKey> = ["needsYou", "recent", "quiet"];

const SECTION_ORDER: Record<HistorySectionKey, Order.Order<Signal>> = {
  needsYou: ACTIVE_ORDER,
  recent: RECENT_ORDER,
  quiet: RECENT_ORDER,
};

export const peopleAllSections = <S extends Signal>({
  signals,
  now,
}: PeopleAllSectionsOptions<S>): ReadonlyArray<PeopleSection<S>> => {
  const grouped = Array.groupBy(
    Array.filterMap(signals, (signal) =>
      Option.map(historySectionOf(signal, now), (key) => ({ key, signal })),
    ),
    ({ key }) => key,
  );

  return Array.filterMap(HISTORY_SECTIONS, (key) =>
    Option.map(Option.fromNullable(grouped[key]), (rows) => ({
      key,
      signals: Array.sort(
        Array.map(rows, ({ signal }) => signal),
        SECTION_ORDER[key],
      ),
    })),
  );
};
