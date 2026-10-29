import type { MemoryScope } from "@reintersect/agent-memory";
import type { SourceMemory, SourceReaderFacts } from "./types.ts";
import { circleStoryGate } from "@reintersect/effect/schema";
import { Array, HashMap, HashSet, Match, Option, Order, pipe } from "effect";
import { circleIdOf } from "./readers.ts";
import { NarrowingDecision } from "./types.ts";

interface CircleCandidate {
  readonly teamId: string;
  readonly readers: HashSet.HashSet<string>;
}

const WIDEST_CIRCLE_FIRST = Order.combine(
  Order.mapInput(Order.reverse(Order.number), ({ readers }: CircleCandidate) =>
    HashSet.size(readers),
  ),
  Order.mapInput(Order.string, ({ teamId }: CircleCandidate) => teamId),
);

const circleReaders = (facts: SourceReaderFacts, teamId: string) =>
  Option.getOrElse(HashMap.get(facts.readers, circleStoryGate(teamId)), () =>
    HashSet.empty<string>(),
  );

const scopeReaders = (facts: SourceReaderFacts, scope: MemoryScope) =>
  Match.value(scope).pipe(
    Match.discriminatorsExhaustive("kind")({
      member: ({ memberId }) => Option.some(HashSet.make(memberId)),
      pair: ({ memberAId, memberBId }) => Option.some(HashSet.make(memberAId, memberBId)),
      circle: ({ teamId }) => Option.some(circleReaders(facts, teamId)),
      workspace: () => Option.none<HashSet.HashSet<string>>(),
      repository: () => Option.none<HashSet.HashSet<string>>(),
    }),
  );

interface FitsOptions {
  readonly facts: SourceReaderFacts;
  readonly allowed: HashSet.HashSet<string>;
  readonly scope: MemoryScope;
}

const fits = ({ facts, allowed, scope }: FitsOptions) =>
  Option.match(scopeReaders(facts, scope), {
    onNone: () => HashSet.size(allowed) >= facts.activeMemberCount,
    onSome: (readers) => HashSet.isSubset(readers, allowed),
  });

interface NarrowTargetOptions {
  readonly memory: SourceMemory;
  readonly facts: SourceReaderFacts;
  readonly allowed: HashSet.HashSet<string>;
  readonly scope: MemoryScope;
}

const narrowTarget = ({ memory, facts, allowed, scope }: NarrowTargetOptions) => {
  const reach = scopeReaders(facts, scope);
  const offered = Array.dedupe([
    ...Array.filterMap(memory.sources, circleIdOf),
    ...Array.flatMap(memory.sources, (gate) =>
      Option.getOrElse(HashMap.get(facts.sharedCircleIds, gate), () => Array.empty<string>()),
    ),
  ]);

  return pipe(
    offered,
    Array.filter((teamId) => !(scope.kind === "circle" && scope.teamId === teamId)),
    Array.map((teamId): CircleCandidate => ({ teamId, readers: circleReaders(facts, teamId) })),
    Array.filter(
      ({ readers }) =>
        HashSet.size(readers) > 0 &&
        HashSet.isSubset(readers, allowed) &&
        Option.match(reach, {
          onNone: () => true,
          onSome: (current) => HashSet.isSubset(readers, current),
        }),
    ),
    Array.sort(WIDEST_CIRCLE_FIRST),
    Array.head,
    Option.match({
      onNone: () => NarrowingDecision.Retire(),
      onSome: ({ teamId }) =>
        NarrowingDecision.Narrow({
          scope: { kind: "circle", organizationId: scope.organizationId, teamId },
        }),
    }),
  );
};

const followsItsSources = (scope: MemoryScope) =>
  scope.kind === "workspace" || scope.kind === "repository" || scope.kind === "circle";

export interface DecideNarrowingOptions {
  readonly memory: SourceMemory;
  readonly facts: SourceReaderFacts;
}

export const decideNarrowing = ({ memory, facts }: DecideNarrowingOptions) => {
  const constraints = Array.filterMap(memory.sources, (gate) => HashMap.get(facts.readers, gate));

  if (!Array.isNonEmptyReadonlyArray(constraints)) return NarrowingDecision.Keep();

  const allowed = Array.reduce(
    Array.tailNonEmpty(constraints),
    Array.headNonEmpty(constraints),
    (left, right) => HashSet.intersection(left, right),
  );

  return Option.match(memory.scope, {
    onNone: () => NarrowingDecision.Keep(),
    onSome: (scope) => {
      if (!followsItsSources(scope) || fits({ facts, allowed, scope })) {
        return NarrowingDecision.Keep();
      }

      return narrowTarget({ memory, facts, allowed, scope });
    },
  });
};
