import type { Prisma } from "@reintersect/database";
import { PrismaService } from "@reintersect/database";
import { Clock, Effect, Option } from "effect";

export interface MemoryContradictionWrite {
  readonly conversationId: string | null;
  readonly memberId: string;
  readonly newMemoryId: string;
  readonly organizationId: string;
  readonly previousMemoryId: string;
}

export interface MemoryContradictionSide {
  readonly createdAt: Date;
  readonly id: string;
  readonly text: string;
}

export interface MemoryContradiction {
  readonly conversationId: string | null;
  readonly id: string;
  readonly latest: MemoryContradictionSide;
  readonly previous: MemoryContradictionSide;
}

const CONTRADICTION_SIDE_SELECT = {
  id: true,
  text: true,
  createdAt: true,
} satisfies Prisma.AgentMemorySelect;

export const recordContradictions = Effect.fn("agentMemory.contradictions.record")(function* (
  rows: ReadonlyArray<MemoryContradictionWrite>,
) {
  const db = yield* PrismaService;

  if (rows.length === 0) return 0;

  const written = yield* db.agentMemoryContradiction.createMany({ data: [...rows] });

  return written.count;
});

export interface TakeContradictionOptions {
  readonly memberId: string;
}

export const takeContradiction = Effect.fn("agentMemory.contradictions.take")(function* ({
  memberId,
}: TakeContradictionOptions) {
  const db = yield* PrismaService;

  const pending = yield* db.agentMemoryContradiction
    .findFirst({
      where: { memberId, consumedAt: null },
      orderBy: { createdAt: "desc" },
      select: {
        id: true,
        conversationId: true,
        previousMemory: { select: CONTRADICTION_SIDE_SELECT },
        newMemory: { select: CONTRADICTION_SIDE_SELECT },
      },
    })
    .pipe(Effect.map(Option.fromNullable));

  if (Option.isNone(pending)) return Option.none<MemoryContradiction>();

  const consumedAt = new Date(yield* Clock.currentTimeMillis);
  const claimed = yield* db.agentMemoryContradiction.updateMany({
    where: { id: pending.value.id, consumedAt: null },
    data: { consumedAt },
  });

  if (claimed.count === 0) return Option.none<MemoryContradiction>();

  return Option.some<MemoryContradiction>({
    conversationId: pending.value.conversationId,
    id: pending.value.id,
    latest: pending.value.newMemory,
    previous: pending.value.previousMemory,
  });
});
