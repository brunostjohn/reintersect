import type { Prisma } from "@reintersect/database";
import type { ReadableGraph, ReadableGraphOptions } from "./types";
import { PrismaService } from "@reintersect/database";
import { Array, Clock, Effect, Option } from "effect";
import { currentRelationWhere, readableMemoryWhere } from "#search/relations";
import { canonicalNodes } from "./canonical";
import { READABLE_GRAPH_MENTION_ROW_LIMIT, READABLE_GRAPH_QUERY_CONCURRENCY } from "./constants";
import { coMentionPairs, relationEdges } from "./edges";
import { readableScopes } from "./scopes";

const touchedMemoryWhere = (memberId: string): Prisma.AgentMemoryWhereInput => ({
  OR: [
    { scopeKind: "member", memberId },
    { aboutMemberId: memberId },
    { provenance: { some: { authorMemberId: memberId } } },
  ],
});

export const readableGraph = Effect.fn("agentMemory.graph.readable")(function* ({
  subject,
}: ReadableGraphOptions) {
  const db = yield* PrismaService;

  const nowMillis = yield* Clock.currentTimeMillis;
  const { circleKeys, keys, scopes } = yield* readableScopes(subject);
  const readable = readableMemoryWhere({ nowMillis, subject });
  const entityWhere = {
    organizationId: subject.orgId,
    scopeKey: { in: [...keys] },
    memory: readable,
  } satisfies Prisma.AgentMemoryEntityWhereInput;
  const [entities, touched, inCircle, aliases, relations, mentions] = yield* Effect.all(
    [
      db.agentMemoryEntity.groupBy({
        by: ["normalizedName", "name", "type", "memberId"],
        where: entityWhere,
        _count: { _all: true },
        _min: { createdAt: true },
      }),
      db.agentMemoryEntity.groupBy({
        by: ["normalizedName"],
        where: {
          ...entityWhere,
          memory: { AND: [readable, touchedMemoryWhere(subject.memberId)] },
        },
      }),
      circleKeys.length === 0
        ? Effect.succeed(Array.empty<{ readonly normalizedName: string }>())
        : db.agentMemoryEntity.groupBy({
            by: ["normalizedName"],
            where: { ...entityWhere, scopeKey: { in: [...circleKeys] } },
          }),
      db.agentMemoryEntityAlias.findMany({
        where: { organizationId: subject.orgId, scopeKey: { in: [...keys] } },
        select: { aliasNormalized: true, canonicalNormalized: true, canonicalName: true },
      }),
      db.agentMemoryRelation.groupBy({
        by: ["subjectNormalized", "objectNormalized", "relation"],
        where: currentRelationWhere({ nowMillis, scopes, subject }),
        _count: { _all: true },
        _min: { createdAt: true },
      }),
      db.agentMemoryEntity.findMany({
        where: entityWhere,
        select: { memoryId: true, normalizedName: true },
        orderBy: [{ createdAt: "desc" }, { id: "desc" }],
        take: READABLE_GRAPH_MENTION_ROW_LIMIT,
      }),
    ],
    { concurrency: READABLE_GRAPH_QUERY_CONCURRENCY },
  );
  const { keyOf, nodes } = canonicalNodes({
    aliases,
    entities: Array.filterMap(entities, (row) =>
      Option.map(Option.fromNullable(row._min.createdAt), (createdAt) => ({
        normalizedName: row.normalizedName,
        name: row.name,
        type: row.type,
        memberId: row.memberId,
        count: row._count._all,
        firstSeenAt: createdAt.getTime(),
      })),
    ),
    inCircle: Array.map(inCircle, ({ normalizedName }) => normalizedName),
    touched: Array.map(touched, ({ normalizedName }) => normalizedName),
  });
  const edges = relationEdges({
    keyOf,
    relations: Array.filterMap(relations, (row) =>
      Option.map(Option.fromNullable(row._min.createdAt), (createdAt) => ({
        subjectNormalized: row.subjectNormalized,
        objectNormalized: row.objectNormalized,
        relation: row.relation,
        count: row._count._all,
        firstSeenAt: createdAt.getTime(),
      })),
    ),
  });
  const coMentions = coMentionPairs({ keyOf, mentions });

  yield* Effect.annotateCurrentSpan({
    "memory.graph_scopes": scopes.length,
    "memory.graph_nodes": nodes.length,
    "memory.graph_edges": edges.length,
    "memory.graph_co_mentions": coMentions.length,
    "memory.graph_mention_rows": mentions.length,
  });

  return { nodes, edges, coMentions } satisfies ReadableGraph;
});
