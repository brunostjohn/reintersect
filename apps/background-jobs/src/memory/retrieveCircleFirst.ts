import type { MemoryScope, RetrieveOptions } from "@reintersect/agent-memory";
import { AgentMemory } from "@reintersect/agent-memory";
import { Array, Effect, HashSet } from "effect";

const publicCircleShare = (limit: number) => Math.max(1, Math.floor(limit / 3));

export interface CircleFirstOptions<A extends { readonly id: string }> {
  readonly own: ReadonlyArray<A>;
  readonly publicFacts: ReadonlyArray<A>;
  readonly limit: number;
}

export const circleFirst = <A extends { readonly id: string }>({
  own,
  publicFacts,
  limit,
}: CircleFirstOptions<A>) => {
  const ownIds = HashSet.fromIterable(Array.map(own, ({ id }) => id));
  const others = Array.filter(publicFacts, ({ id }) => !HashSet.has(ownIds, id));
  const publicSlots = Math.min(
    others.length,
    Math.max(limit - own.length, publicCircleShare(limit)),
  );

  return [...Array.take(own, limit - publicSlots), ...Array.take(others, publicSlots)];
};

export interface RetrieveCircleFirstOptions extends Omit<RetrieveOptions, "scopes" | "limit"> {
  readonly ownScopes: ReadonlyArray<MemoryScope>;
  readonly publicScopes: ReadonlyArray<MemoryScope>;
  readonly limit: number;
  readonly keywordOnly?: boolean;
}

export const retrieveCircleFirst = Effect.fn("memory.retrieveCircleFirst")(function* ({
  ownScopes,
  publicScopes,
  limit,
  keywordOnly = false,
  ...options
}: RetrieveCircleFirstOptions) {
  const agentMemory = yield* AgentMemory;

  const retrieve = (scopes: ReadonlyArray<MemoryScope>) =>
    keywordOnly
      ? agentMemory.retrieveKeyword({ ...options, limit, scopes })
      : agentMemory.retrieve({ ...options, limit, scopes });

  if (!Array.isNonEmptyReadonlyArray(publicScopes)) return yield* retrieve(ownScopes);
  if (!Array.isNonEmptyReadonlyArray(ownScopes)) return yield* retrieve(publicScopes);

  const [own, publicFacts] = yield* Effect.all([retrieve(ownScopes), retrieve(publicScopes)], {
    concurrency: 2,
  });

  yield* Effect.annotateCurrentSpan({
    "memory.circle_first.own": own.length,
    "memory.circle_first.public": publicFacts.length,
  });

  return circleFirst({ own, publicFacts, limit });
});
