import type { MemoryScope, MemorySubject } from "@reintersect/agent-memory";
import type { AgentMemoryToolContextValue } from "#ai/tools/conversationContext";
import type { DmPair } from "#dmExtras/types";
import { AgentMemory } from "@reintersect/agent-memory";
import { AGENT_MEMORY_CURRENT_WHERE, PrismaService } from "@reintersect/database";
import { redactSecrets } from "@reintersect/effect/utils";
import { Array, Duration, Effect, Ref } from "effect";
import { promptMemoryText } from "#ai/prompts/index";
import { EMPTY_AGENT_TURN_MEMORY_RECORD } from "#ai/tools/conversationContext";
import { pairScopeOf } from "#dmExtras/memory/source";

export const DM_AGENT_PAIR_MEMORIES = 30;

export const DM_AGENT_SHARED_MEMORIES = 6;

const SHARED_MEMORY_TIMEOUT = Duration.seconds(3);

const MEMORY_QUERY_MAX_CHARS = 500;

export interface DmAgentMemoryEntry {
  readonly text: string;
  readonly date: Date;
}

export const loadPairMemories = Effect.fn("dmExtras.agent.pairMemories")(function* (pair: DmPair) {
  const db = yield* PrismaService;

  const scope = pairScopeOf(pair);
  const rows = yield* db.agentMemory.findMany({
    where: {
      ...AGENT_MEMORY_CURRENT_WHERE,
      organizationId: pair.organizationId,
      scopeKind: "pair",
      pairMemberAId: scope.memberAId,
      pairMemberBId: scope.memberBId,
    },
    orderBy: { createdAt: "desc" },
    take: DM_AGENT_PAIR_MEMORIES,
    select: { text: true, createdAt: true },
  });

  return Array.map(
    rows,
    ({ text, createdAt }): DmAgentMemoryEntry => ({
      text: promptMemoryText(text),
      date: createdAt,
    }),
  );
});

interface SharedScopesOptions {
  readonly pair: DmPair;
  readonly sharedCircleIds: ReadonlyArray<string>;
}

const sharedMemoryScopes = ({
  pair,
  sharedCircleIds,
}: SharedScopesOptions): ReadonlyArray<MemoryScope> => [
  { kind: "workspace", organizationId: pair.organizationId },
  ...Array.map(
    sharedCircleIds,
    (teamId): MemoryScope => ({ kind: "circle", organizationId: pair.organizationId, teamId }),
  ),
];

export const dmAgentMemoryScopes = (options: SharedScopesOptions): ReadonlyArray<MemoryScope> => [
  ...sharedMemoryScopes(options),
  pairScopeOf(options.pair),
];

interface SharedMemoriesOptions extends SharedScopesOptions {
  readonly subject: MemorySubject;
  readonly query: string;
  readonly sensitiveValues: ReadonlyArray<string>;
}

export const loadSharedMemories = ({
  pair,
  sharedCircleIds,
  subject,
  query,
  sensitiveValues,
}: SharedMemoriesOptions) =>
  Effect.gen(function* () {
    const agentMemory = yield* AgentMemory;

    const retrieved = yield* agentMemory.retrieve({
      entityIndex: false,
      hops: 0,
      limit: DM_AGENT_SHARED_MEMORIES,
      query: query.slice(0, MEMORY_QUERY_MAX_CHARS),
      scopes: sharedMemoryScopes({ pair, sharedCircleIds }),
      subject,
    });

    return Array.map(
      Array.take(retrieved, DM_AGENT_SHARED_MEMORIES),
      (memory): DmAgentMemoryEntry => ({
        text: promptMemoryText(redactSecrets(memory.text, sensitiveValues)),
        date: memory.createdAt,
      }),
    );
  }).pipe(
    Effect.timeout(SHARED_MEMORY_TIMEOUT),
    Effect.catchAllCause((cause) =>
      Effect.logWarning("Answering in a DM without shared memory", { cause }).pipe(
        Effect.as(Array.empty<DmAgentMemoryEntry>()),
      ),
    ),
  );

interface MemoryPermissionsOptions extends SharedScopesOptions {
  readonly agentMessageId: string;
  readonly sensitiveValues: ReadonlyArray<string>;
}

export const makeDmAgentMemoryPermissions = Effect.fn("dmExtras.agent.memoryPermissions")(
  function* ({ pair, sharedCircleIds, agentMessageId, sensitiveValues }: MemoryPermissionsOptions) {
    return {
      allowedScopes: yield* Ref.make(dmAgentMemoryScopes({ pair, sharedCircleIds })),
      privateConversation: false,
      participantMemberIds: [pair.memberAId, pair.memberBId],
      assistantMessageId: yield* Ref.make(agentMessageId),
      attributionMemberId: yield* Ref.make<string | undefined>(undefined),
      record: yield* Ref.make(EMPTY_AGENT_TURN_MEMORY_RECORD),
      sensitiveValues,
      codingEnabled: false,
      connectedCircle: false,
      repositories: [],
    } satisfies AgentMemoryToolContextValue;
  },
);
