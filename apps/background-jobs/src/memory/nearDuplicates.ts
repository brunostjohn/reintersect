import type {
  MemoryDedupFact,
  MemoryNearDuplicateOutcome,
  MemoryNearDuplicateResult,
  MemoryRecordOperation,
  MemoryWrite,
} from "@reintersect/agent-memory";
import { AgentMemory } from "@reintersect/agent-memory";
import { Effect, Array as EffectArray, HashMap, Match, Option, pipe } from "effect";

export interface ApplyNearDuplicatesOptions {
  readonly operations: ReadonlyArray<MemoryRecordOperation>;
  readonly organizationId: string;
}

const dedupFact = ({ kind, scope, text }: MemoryWrite): MemoryDedupFact => ({ kind, scope, text });

const outcomeCount = (
  results: ReadonlyArray<MemoryNearDuplicateResult>,
  kind: MemoryNearDuplicateOutcome["kind"],
) => EffectArray.filter(results, ({ outcome }) => outcome.kind === kind).length;

const rewriteOperation = (
  operation: MemoryRecordOperation,
  outcome: MemoryNearDuplicateOutcome,
): Option.Option<MemoryRecordOperation> =>
  Match.value(outcome).pipe(
    Match.when({ kind: "skip" }, () => Option.none<MemoryRecordOperation>()),
    Match.when({ kind: "forgotten" }, () => Option.none<MemoryRecordOperation>()),
    Match.when({ kind: "supersede" }, ({ existingId }) =>
      Option.some<MemoryRecordOperation>({
        operation: "supersede",
        supersedesId: existingId,
        memory: operation.memory,
      }),
    ),
    Match.orElse(() => Option.some(operation)),
  );

export const applyNearDuplicates = Effect.fn("memory.applyNearDuplicates")(function* ({
  operations,
  organizationId,
}: ApplyNearDuplicatesOptions) {
  const agentMemory = yield* AgentMemory;

  const additions = pipe(
    operations,
    EffectArray.filterMap((operation, index) =>
      operation.operation === "add"
        ? Option.some({ fact: dedupFact(operation.memory), index })
        : Option.none(),
    ),
  );

  if (additions.length === 0)
    return { nearForgotten: 0, nearSkipped: 0, nearSuperseded: 0, operations };

  const results = yield* agentMemory
    .nearDuplicates({ facts: additions.map(({ fact }) => fact), organizationId })
    .pipe(
      Effect.catchAll((error) =>
        Effect.logWarning("Skipped the memory near-duplicate pass", {
          organizationId,
          reason: error._tag,
        }).pipe(Effect.as(EffectArray.empty<MemoryNearDuplicateResult>())),
      ),
    );
  const outcomes = HashMap.fromIterable(
    pipe(
      results,
      EffectArray.filterMap(({ factIndex, outcome }) =>
        pipe(
          EffectArray.get(additions, factIndex),
          Option.map(({ index }) => [index, outcome] as const),
        ),
      ),
    ),
  );

  return {
    nearForgotten: outcomeCount(results, "forgotten"),
    nearSkipped: outcomeCount(results, "skip"),
    nearSuperseded: outcomeCount(results, "supersede"),
    operations: pipe(
      operations,
      EffectArray.filterMap((operation, index) =>
        pipe(
          HashMap.get(outcomes, index),
          Option.match({
            onNone: () => Option.some(operation),
            onSome: (outcome) => rewriteOperation(operation, outcome),
          }),
        ),
      ),
    ),
  };
});
