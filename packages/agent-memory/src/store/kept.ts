import type { MemorySourceCall } from "#schema/index";
import { AGENT_MEMORY_CURRENT_WHERE, PrismaService } from "@reintersect/database";
import { Effect } from "effect";
import { MemoryNotFoundError } from "#errors";
import { memoryProvenanceColumns } from "./rows";
import { retryOnTransactionConflict } from "./transaction";

export interface KeptProvenance {
  readonly source: MemorySourceCall;
  readonly authorMemberId: string | null;
  readonly observedAt: Date;
  readonly quote: string | null;
}

export interface MarkKeptOptions {
  readonly keptAt: Date;
  readonly memoryId: string;
  readonly organizationId: string;
  readonly provenance: KeptProvenance;
}

export const markKept = Effect.fn("agentMemory.markKept")(function* ({
  keptAt,
  memoryId,
  organizationId,
  provenance,
}: MarkKeptOptions) {
  const db = yield* PrismaService;

  yield* Effect.annotateCurrentSpan({
    "memory.kept.memory_id": memoryId,
    "memory.kept.call_id": provenance.source.callId,
  });

  return yield* retryOnTransactionConflict(
    db.$transaction(
      Effect.gen(function* () {
        const { count } = yield* db.agentMemory.updateMany({
          where: {
            id: memoryId,
            organizationId,
            kind: "commitment",
            keptAt: null,
            ...AGENT_MEMORY_CURRENT_WHERE,
          },
          data: { keptAt },
        });

        if (count === 0) {
          return yield* new MemoryNotFoundError({
            memoryId,
            message: "That memory is not a current open commitment.",
          });
        }

        yield* db.agentMemoryProvenance.createMany({
          data: [{ memoryId, ...memoryProvenanceColumns(provenance) }],
          skipDuplicates: true,
        });

        return { memoryId };
      }),
    ),
  );
});
