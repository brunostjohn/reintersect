import type { RetractMemoryFactsOptions } from "./types.ts";
import { PrismaService } from "@reintersect/database";
import { Array, Effect, HashSet, Option } from "effect";
import {
  currentStoryEditMemories,
  retractStoryMemories,
  storyProvenanceFrom,
} from "#stories/memory/retract";
import { memoryProvenanceFrom } from "#stories/purge/refs";
import { storyRowGate } from "#stories/write/passes";
import { coveredStories, storyTargetKey } from "./audience.ts";
import { STORY_REGATE_REF_CHUNK } from "./contract.ts";
import { MEMORY_SCOPE_SELECT, scopeKeyOf, scopesWithin } from "./memoryScope.ts";
import { heldCheck, needsNarrowing, safeGates } from "./narrow.ts";

export const retractMemoryFacts = Effect.fn("stories.regate.memoryFacts")(function* ({
  organizationId,
  batch: { gate, target, refs },
  steerIds,
  citingStoryIds,
}: RetractMemoryFactsOptions) {
  const db = yield* PrismaService;

  if (!Array.isNonEmptyReadonlyArray(refs)) return 0;

  const provenanceFilters = [
    ...Array.map(Array.chunksOf(refs, STORY_REGATE_REF_CHUNK), memoryProvenanceFrom),
    ...Array.map(Array.chunksOf(steerIds, STORY_REGATE_REF_CHUNK), (chunk) =>
      storyProvenanceFrom({ steerIds: chunk, citingStoryIds: [] }),
    ),
    ...Array.map(Array.chunksOf(citingStoryIds, STORY_REGATE_REF_CHUNK), (chunk) =>
      storyProvenanceFrom({ steerIds: [], citingStoryIds: chunk }),
    ),
  ];
  const found = yield* Effect.forEach(provenanceFilters, (filters) =>
    db.storyMemoryFact.findMany({
      where: { story: { organizationId }, memory: { provenance: { some: { OR: filters } } } },
      select: { id: true, storyId: true, gateKey: true, memory: { select: MEMORY_SCOPE_SELECT } },
    }),
  );
  const facts = Array.dedupeWith(Array.flatten(found), (left, right) => left.id === right.id);

  if (!Array.isNonEmptyReadonlyArray(facts)) return 0;

  const held = Array.map(facts, (fact) => ({
    ...fact,
    held: Option.getOrNull(storyRowGate(fact.gateKey)),
  }));
  const covered = yield* coveredStories({
    organizationId,
    storyIds: Array.dedupe(Array.map(facts, ({ storyId }) => storyId)),
    targets: [target],
  });
  const safe = yield* safeGates({
    organizationId,
    checks: Array.filterMap(held, ({ held: factGate }) =>
      heldCheck({ held: factGate, gate, target }),
    ),
  });
  const keptScopes = yield* scopesWithin({
    organizationId,
    scopes: Array.map(facts, ({ memory }) => memory),
    target,
  });

  const retracted = Array.filter(
    held,
    ({ storyId, held: factGate, memory }) =>
      !(
        HashSet.has(keptScopes, scopeKeyOf(memory)) &&
        (HashSet.has(covered, storyTargetKey(storyId, target)) ||
          !needsNarrowing({ held: factGate, gate, target, safe }))
      ),
  );

  yield* Effect.forEach(
    Array.chunksOf(
      Array.map(retracted, ({ id }) => id),
      STORY_REGATE_REF_CHUNK,
    ),
    (ids) => db.storyMemoryFact.deleteMany({ where: { id: { in: ids } } }),
    { discard: true },
  );

  return retracted.length;
});

export const retireStoryMemories = Effect.fn("stories.regate.storyMemories")(function* ({
  organizationId,
  batch: { target },
  steerIds,
}: RetractMemoryFactsOptions) {
  if (!Array.isNonEmptyReadonlyArray(steerIds)) return 0;

  const found = yield* Effect.forEach(Array.chunksOf(steerIds, STORY_REGATE_REF_CHUNK), (chunk) =>
    currentStoryEditMemories({ organizationId, steerIds: chunk, citingStoryIds: [] }),
  );
  const memories = Array.dedupeWith(Array.flatten(found), (left, right) => left.id === right.id);
  const keptScopes = yield* scopesWithin({ organizationId, scopes: memories, target });
  const retired = Array.filterMap(memories, (memory) =>
    Option.liftPredicate(memory.id, () => !HashSet.has(keptScopes, scopeKeyOf(memory))),
  );

  return yield* retractStoryMemories({ organizationId, memoryIds: retired });
});
