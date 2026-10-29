import type { MemoryScopeKind, MemorySourceKind } from "@reintersect/agent-memory";
import type { Prisma } from "@reintersect/database";
import type { NarrowSourceKind, SourceMemoriesPageOptions, SourceMemory } from "./types.ts";
import { memoryRowScope } from "@reintersect/agent-memory";
import { AGENT_MEMORY_CURRENT_WHERE, PrismaService } from "@reintersect/database";
import { agentChatStoryGate, circleStoryGate } from "@reintersect/effect/schema";
import { Array, Effect, Match, Option, pipe } from "effect";
import { SOURCE_MEMORY_NARROWING_PAGE_SIZE } from "./contract.ts";

const UNBOUND_SOURCE_KINDS = ["manual", "storyEdit"] satisfies ReadonlyArray<MemorySourceKind>;

const SOURCE_BOUND_SCOPE_KINDS = [
  "circle",
  "workspace",
  "repository",
] satisfies ReadonlyArray<MemoryScopeKind>;

const BOUND_PROVENANCE_WHERE = {
  sourceKind: { notIn: UNBOUND_SOURCE_KINDS },
} satisfies Prisma.AgentMemoryProvenanceWhereInput;

const PROVENANCE_PLACE_SELECT = {
  conversationId: true,
  post: { select: { teamId: true } },
  reply: { select: { teamId: true, post: { select: { teamId: true } } } },
  call: { select: { teamId: true } },
} satisfies Prisma.AgentMemoryProvenanceSelect;

type ProvenancePlace = Prisma.AgentMemoryProvenanceGetPayload<{
  select: typeof PROVENANCE_PLACE_SELECT;
}>;

const fromSourceWhere = (source: NarrowSourceKind, id: string) =>
  Match.value(source).pipe(
    Match.withReturnType<Prisma.AgentMemoryProvenanceWhereInput>(),
    Match.when("circle", () => ({
      OR: [
        { post: { is: { teamId: id } } },
        { reply: { is: { OR: [{ teamId: id }, { post: { is: { teamId: id } } }] } } },
        { call: { is: { teamId: id } } },
        { conversation: { is: { sharedWithCircles: { some: { teamId: id } } } } },
      ],
    })),
    Match.when("agentChat", () => ({ conversationId: id })),
    Match.exhaustive,
  );

const sourceGatesOf = ({ conversationId, post, reply, call }: ProvenancePlace) => [
  ...pipe(
    [post?.teamId, reply?.teamId ?? reply?.post?.teamId, call?.teamId],
    Array.filterMap(Option.fromNullable),
    Array.map(circleStoryGate),
  ),
  ...Array.map(Option.toArray(Option.fromNullable(conversationId)), agentChatStoryGate),
];

export const sourceMemoriesPage = Effect.fn("memory.sourceNarrowing.page")(function* ({
  organizationId,
  source,
  id,
  after,
}: SourceMemoriesPageOptions) {
  const db = yield* PrismaService;

  const rows = yield* db.agentMemory.findMany({
    where: {
      ...AGENT_MEMORY_CURRENT_WHERE,
      organizationId,
      scopeKind: { in: SOURCE_BOUND_SCOPE_KINDS },
      provenance: { some: { ...BOUND_PROVENANCE_WHERE, ...fromSourceWhere(source, id) } },
      ...Option.match(after, {
        onNone: () => ({}),
        onSome: (cursor) => ({ id: { gt: cursor } }),
      }),
    },
    orderBy: { id: "asc" },
    take: SOURCE_MEMORY_NARROWING_PAGE_SIZE,
    select: {
      id: true,
      organizationId: true,
      scopeKey: true,
      repositoryFullName: true,
      provenance: { where: BOUND_PROVENANCE_WHERE, select: PROVENANCE_PLACE_SELECT },
    },
  });

  return Array.map(
    rows,
    (row): SourceMemory => ({
      id: row.id,
      scopeKey: row.scopeKey,
      scope: memoryRowScope(row),
      sources: Array.dedupe(Array.flatMap(row.provenance, sourceGatesOf)),
    }),
  );
});
