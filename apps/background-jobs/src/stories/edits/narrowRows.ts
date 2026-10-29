import type { NarrowBlockRowsOptions, NarrowMemoryFactsOptions } from "./types.ts";
import { PrismaService } from "@reintersect/database";
import { gateColumns } from "@reintersect/zero/helpers";
import { Array, Effect, HashSet, Option } from "effect";
import { heldNarrowing } from "#stories/regate/heldGates";
import { MEMORY_SCOPE_SELECT, scopeKeyOf, scopesWithin } from "#stories/regate/memoryScope";
import { storyRowGate } from "#stories/write/passes";

const NO_FACTS = { factsRetracted: 0, factsNarrowed: 0 };

const idsOf = (rows: ReadonlyArray<{ readonly id: string }>) => Array.map(rows, ({ id }) => id);

const heldOf = <Row extends { readonly gateKey: string }>(row: Row) => ({
  ...row,
  held: Option.getOrNull(storyRowGate(row.gateKey)),
});

export const narrowMemoryFacts = Effect.fn("stories.edits.narrowMemoryFacts")(function* ({
  organizationId,
  gate,
  steerIds,
}: NarrowMemoryFactsOptions) {
  const db = yield* PrismaService;

  if (!Array.isNonEmptyReadonlyArray(steerIds)) return NO_FACTS;

  const found = yield* db.storyMemoryFact.findMany({
    where: {
      story: { organizationId },
      memory: {
        provenance: { some: { sourceKind: "storyEdit", storySteerId: { in: [...steerIds] } } },
      },
    },
    select: { id: true, gateKey: true, memory: { select: MEMORY_SCOPE_SELECT } },
  });
  const facts = Array.map(found, heldOf);
  const keptScopes = yield* scopesWithin({
    organizationId,
    scopes: Array.map(facts, ({ memory }) => memory),
    target: gate,
  });
  const decide = yield* heldNarrowing({
    organizationId,
    gate,
    target: gate,
    helds: Array.map(facts, ({ held }) => held),
  });

  const [retracted, kept] = Array.partition(
    facts,
    ({ memory, held }) =>
      HashSet.has(keptScopes, scopeKeyOf(memory)) && decide(held) !== "inexpressible",
  );
  const narrowed = Array.filter(kept, ({ held }) => decide(held) === "narrow");

  yield* db.storyMemoryFact
    .deleteMany({ where: { id: { in: idsOf(retracted) } } })
    .pipe(Effect.when(() => Array.isNonEmptyReadonlyArray(retracted)));
  yield* db.storyMemoryFact
    .updateMany({ where: { id: { in: idsOf(narrowed) } }, data: gateColumns(gate) })
    .pipe(Effect.when(() => Array.isNonEmptyReadonlyArray(narrowed)));

  return { factsRetracted: retracted.length, factsNarrowed: narrowed.length };
});

export const narrowBlockRevisions = Effect.fn("stories.edits.narrowRevisions")(function* ({
  organizationId,
  storyId,
  blockIds,
  gate,
}: NarrowBlockRowsOptions) {
  const db = yield* PrismaService;

  const found = yield* db.storyRevision.findMany({
    where: { storyId, ops: { some: { blockId: { in: [...blockIds] } } } },
    select: { id: true, gateKey: true },
  });
  const revisions = Array.map(found, heldOf);
  const decide = yield* heldNarrowing({
    organizationId,
    gate,
    target: gate,
    helds: Array.map(revisions, ({ held }) => held),
  });

  const narrowed = Array.filter(revisions, ({ held }) => decide(held) === "narrow");
  const cleared = Array.filter(revisions, ({ held }) => decide(held) === "inexpressible");

  yield* db.storyRevision
    .updateMany({ where: { id: { in: idsOf(narrowed) } }, data: gateColumns(gate) })
    .pipe(Effect.when(() => Array.isNonEmptyReadonlyArray(narrowed)));
  yield* db.storyRevision
    .updateMany({ where: { id: { in: idsOf(cleared) } }, data: { summary: "" } })
    .pipe(Effect.when(() => Array.isNonEmptyReadonlyArray(cleared)));

  return { revisionsNarrowed: narrowed.length, revisionsCleared: cleared.length };
});
