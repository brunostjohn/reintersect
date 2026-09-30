import type { Prisma } from "@reintersect/database";
import type { MemoryScope, MemorySubject } from "#schema/index";
import {
  AGENT_MEMORY_CURRENT_WHERE,
  agentMemoryAccessibleBy,
  PrismaService,
} from "@reintersect/database";
import { Clock, Effect, Option } from "effect";
import { scopeKey } from "#schema/index";
import { WITHOUT_CALL_NOTES_WHERE } from "#store/rows";

export interface MemoryWorkStateFact {
  readonly createdAt: Date;
  readonly entities: ReadonlyArray<string>;
  readonly id: string;
  readonly text: string;
}

export interface LatestWorkStateOptions {
  readonly notBefore: Date;
  readonly scope: MemoryScope;
  readonly subject: MemorySubject;
}

const WORK_STATE_SELECT = {
  id: true,
  text: true,
  createdAt: true,
  entities: { select: { normalizedName: true } },
} satisfies Prisma.AgentMemorySelect;

export const latestWorkState = Effect.fn("agentMemory.latestWorkState")(function* ({
  notBefore,
  scope,
  subject,
}: LatestWorkStateOptions) {
  const db = yield* PrismaService;

  const nowMillis = yield* Clock.currentTimeMillis;
  const row = yield* db.agentMemory.findFirst({
    where: {
      ...AGENT_MEMORY_CURRENT_WHERE,
      organizationId: subject.orgId,
      scopeKey: scopeKey(scope),
      kind: "work_state",
      createdAt: { gte: notBefore },
      AND: [
        agentMemoryAccessibleBy(subject),
        WITHOUT_CALL_NOTES_WHERE,
        { OR: [{ validUntil: null }, { validUntil: { gt: new Date(nowMillis) } }] },
      ],
    },
    select: WORK_STATE_SELECT,
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
  });

  return Option.map(
    Option.fromNullable(row),
    (found): MemoryWorkStateFact => ({
      createdAt: found.createdAt,
      entities: found.entities.map(({ normalizedName }) => normalizedName),
      id: found.id,
      text: found.text,
    }),
  );
});
