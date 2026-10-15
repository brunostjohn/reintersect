import type { Prisma } from "@reintersect/database";
import type { PrismaFindError } from "@reintersect/database/effect";
import { PrismaService } from "@reintersect/database";
import { Array, Effect, HashMap, Option } from "effect";
import { MemoryNotFoundError } from "#errors";

export const SUPERSEDE_CHAIN_MAX_HOPS = 8;

const SUPERSEDE_CHAIN_SELECT = {
  id: true,
  contentHash: true,
  scopeKey: true,
  supersededAt: true,
  supersededById: true,
  forgottenAt: true,
  createdAt: true,
} satisfies Prisma.AgentMemorySelect;

export interface SupersedeChainRow {
  readonly id: string;
  readonly contentHash: string;
  readonly scopeKey: string;
  readonly supersededAt: Date | null;
  readonly supersededById: string | null;
  readonly forgottenAt: Date | null;
  readonly createdAt: Date;
}

interface WalkSupersedeChainsOptions {
  readonly hops: number;
  readonly memoryIds: ReadonlyArray<string>;
  readonly organizationId: string;
}

export const walkSupersedeChains = ({
  hops,
  memoryIds,
  organizationId,
}: WalkSupersedeChainsOptions): Effect.Effect<
  HashMap.HashMap<string, SupersedeChainRow>,
  PrismaFindError | MemoryNotFoundError,
  PrismaService
> =>
  Effect.gen(function* () {
    const db = yield* PrismaService;

    if (memoryIds.length === 0) return HashMap.empty<string, SupersedeChainRow>();

    const rows = yield* db.agentMemory.findMany({
      where: { id: { in: Array.dedupe(memoryIds) }, organizationId },
      select: SUPERSEDE_CHAIN_SELECT,
    });
    const rowsById = HashMap.fromIterable(rows.map((row) => [row.id, row] as const));
    const missing = memoryIds.find((id) => !HashMap.has(rowsById, id));

    if (missing !== undefined)
      return yield* new MemoryNotFoundError({
        memoryId: missing,
        message: "The memory this batch supersedes no longer exists.",
      });

    if (hops >= SUPERSEDE_CHAIN_MAX_HOPS) return rowsById;

    const next = yield* walkSupersedeChains({
      hops: hops + 1,
      memoryIds: Array.filterMap(rows, (row) => Option.fromNullable(row.supersededById)),
      organizationId,
    });

    return HashMap.fromIterable(
      rows.map(
        (row) =>
          [
            row.id,
            row.supersededById === null
              ? row
              : Option.getOrThrow(HashMap.get(next, row.supersededById)),
          ] as const,
      ),
    );
  });
