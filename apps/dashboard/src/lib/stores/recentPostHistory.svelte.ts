import { Array, HashSet, Option, pipe, Schema } from "effect";
import { PersistedState } from "runed";

export const RECENT_POST_HISTORY_LIMIT = 20;
export const RECENT_POST_HISTORY_RETENTION_MS = 30 * 24 * 60 * 60 * 1000;
export const RECENT_POST_HISTORY_STORAGE_PREFIX = "reintersect::recent-post-history";

export const RecentPostVisitSchema = Schema.Struct({
  postId: Schema.String.pipe(Schema.nonEmptyString()),
  visitedAt: Schema.Number.pipe(Schema.finite()),
});

export type RecentPostVisit = Schema.Schema.Type<typeof RecentPostVisitSchema>;

const PersistedRecentPostVisitsSchema = Schema.Array(Schema.Unknown);

export const recentPostHistoryStorageKey = (memberId: string) =>
  `${RECENT_POST_HISTORY_STORAGE_PREFIX}::${memberId}`;

export const normalizeRecentPostVisits = (value: unknown, now: number = Date.now()) =>
  pipe(
    Schema.decodeUnknownOption(PersistedRecentPostVisitsSchema)(value),
    Option.getOrElse(() => Array.empty<unknown>()),
    Array.filterMap((visit) => Schema.decodeUnknownOption(RecentPostVisitSchema)(visit)),
    Array.reduce(
      { postIds: HashSet.empty<string>(), visits: Array.empty<RecentPostVisit>() },
      (history, visit) => {
        if (history.visits.length >= RECENT_POST_HISTORY_LIMIT) return history;
        if (HashSet.has(history.postIds, visit.postId)) return history;
        if (now - visit.visitedAt > RECENT_POST_HISTORY_RETENTION_MS) return history;

        return {
          postIds: HashSet.add(history.postIds, visit.postId),
          visits: Array.append(history.visits, {
            postId: visit.postId,
            visitedAt: Math.min(visit.visitedAt, now),
          }),
        };
      },
    ),
    ({ visits }) => visits,
  );

export const getRecentPostId = (pathname: string) =>
  /^\/circles\/[^/]+\/conversation\/([^/]+)\/?$/.exec(pathname)?.[1];

export const getRecentPostGroupLabel = (visitedAt: number, now: number) => {
  const visited = new Date(visitedAt);
  const current = new Date(now);
  const today = new Date(current.getFullYear(), current.getMonth(), current.getDate());
  const visitDay = new Date(visited.getFullYear(), visited.getMonth(), visited.getDate());
  const daysAgo = Math.round((today.getTime() - visitDay.getTime()) / (24 * 60 * 60 * 1000));

  if (daysAgo === 0) return "Today";
  if (daysAgo === 1) return "Yesterday";

  return visited.toLocaleDateString(undefined, {
    month: "short",
    day: "numeric",
    year: visited.getFullYear() === current.getFullYear() ? undefined : "numeric",
  });
};

export const getRecentPostTime = (visitedAt: number, now: number) => {
  const visited = new Date(visitedAt);
  const current = new Date(now);
  if (
    visited.getFullYear() !== current.getFullYear() ||
    visited.getMonth() !== current.getMonth() ||
    visited.getDate() !== current.getDate()
  ) {
    return undefined;
  }

  const elapsed = Math.max(0, now - visitedAt);
  const minutes = Math.floor(elapsed / (60 * 1000));
  if (minutes < 1) return "now";
  if (minutes < 60) return `${minutes}m`;

  return `${Math.floor(minutes / 60)}h`;
};

export class RecentPostHistoryStore {
  readonly #stored: PersistedState<unknown>;

  constructor(memberId: string) {
    this.#stored = new PersistedState<unknown>(recentPostHistoryStorageKey(memberId), []);
    this.#stored.current = normalizeRecentPostVisits(this.#stored.current);
  }

  get visits() {
    return normalizeRecentPostVisits(this.#stored.current);
  }

  record(postId: string, visitedAt: number = Date.now()) {
    this.#stored.current = [
      { postId, visitedAt },
      ...normalizeRecentPostVisits(this.#stored.current, visitedAt).filter(
        (visit) => visit.postId !== postId,
      ),
    ].slice(0, RECENT_POST_HISTORY_LIMIT);
  }
}
