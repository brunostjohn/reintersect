import type { Prisma } from "@reintersect/database";
import type { PrismaFindOrThrowError } from "@reintersect/database/effect";
import { PrismaService } from "@reintersect/database";
import { Effect, Option } from "effect";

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

export interface WalkSupersedeChainOptions {
  readonly hops: number;
  readonly memoryId: string;
  readonly organizationId: string;
}

export const walkSupersedeChain = ({
  hops,
  memoryId,
  organizationId,
}: WalkSupersedeChainOptions): Effect.Effect<
  SupersedeChainRow,
  PrismaFindOrThrowError,
  PrismaService
> =>
  Effect.gen(function* () {
    const db = yield* PrismaService;

    const row = yield* db.agentMemory.findFirstOrThrow({
      where: { id: memoryId, organizationId },
      select: SUPERSEDE_CHAIN_SELECT,
    });
    const next = Option.fromNullable(row.supersededById);

    if (Option.isNone(next) || hops >= SUPERSEDE_CHAIN_MAX_HOPS) return row;

    return yield* walkSupersedeChain({ hops: hops + 1, memoryId: next.value, organizationId });
  });
