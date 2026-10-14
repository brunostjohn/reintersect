import type { CircleSignal } from "./circleSignals";
import { Array, Option, Order } from "effect";
import { createMatchIndex } from "$lib/search/fuzzyMatch";
import { normalize } from "$lib/search/textMatch";
import { ACTIVITY_ORDER } from "./circleRanking";

export type CircleRowLine =
  | { readonly kind: "waiting"; readonly title: string | null; readonly count: number }
  | { readonly kind: "mentioned"; readonly count: number }
  | { readonly kind: "people"; readonly name: string; readonly others: number }
  | { readonly kind: "new"; readonly count: number }
  | { readonly kind: "none" };

export interface DiscoverInfo {
  readonly name: string;
  readonly others: number;
  readonly count: number;
  readonly knownCount: number;
}

export interface ParticipantInput {
  readonly teamId: string;
  readonly memberId: string;
  readonly member?: { readonly user?: { readonly firstName: string | null } | null } | null;
}

export const rowLine = (
  signal: CircleSignal,
  discover: DiscoverInfo | undefined,
): CircleRowLine => {
  if (!signal.muted && signal.waitingCount > 0) {
    return {
      kind: "waiting",
      title: signal.waitingCount === 1 ? signal.waitingTitle : null,
      count: signal.waitingCount,
    };
  }
  if (!signal.muted && signal.mentionCount > 0) {
    return { kind: "mentioned", count: signal.mentionCount };
  }
  if (!signal.joined && discover !== undefined) {
    return { kind: "people", name: discover.name, others: discover.others };
  }
  if (!signal.muted && signal.hasNew) return { kind: "new", count: signal.unreadCount };

  return { kind: "none" };
};

interface DiscoverInfoOptions {
  readonly participants: ReadonlyArray<ParticipantInput>;
  readonly knownMemberIds: ReadonlySet<string>;
}

export const discoverInfoByTeam = ({ participants, knownMemberIds }: DiscoverInfoOptions) =>
  new Map(
    Array.filterMap(
      Object.entries(Array.groupBy(participants, ({ teamId }) => teamId)),
      ([teamId, rows]) => {
        const people = Array.dedupeWith(rows, (left, right) => left.memberId === right.memberId);
        const known = Array.filter(people, ({ memberId }) => knownMemberIds.has(memberId));

        return Option.map(
          Array.findFirst(Array.appendAll(known, people), (person) =>
            Option.fromNullable(person.member?.user?.firstName),
          ),
          (name) =>
            [
              teamId,
              { name, others: people.length - 1, count: people.length, knownCount: known.length },
            ] as const,
        );
      },
    ),
  );

export const discoverOrder = (infos: ReadonlyMap<string, DiscoverInfo>) =>
  Order.combineAll<CircleSignal>([
    Order.reverse(
      Order.mapInput(
        Order.number,
        ({ teamId }: CircleSignal) => infos.get(teamId)?.knownCount ?? 0,
      ),
    ),
    Order.reverse(
      Order.mapInput(Order.number, ({ teamId }: CircleSignal) => infos.get(teamId)?.count ?? 0),
    ),
    ACTIVITY_ORDER,
  ]);

export const searchSignals = <S extends CircleSignal>(signals: ReadonlyArray<S>, query: string) => {
  if (normalize(query).length === 0) return signals;

  const index = createMatchIndex(signals, ({ team }) => ({
    title: team.name,
    aliases: [team.slug.replaceAll("-", " "), team.description ?? ""],
  }));
  const matched = new Set(Array.map(index.search(query), ({ item }) => item.teamId));

  return Array.filter(signals, ({ teamId }) => matched.has(teamId));
};
