import type { MemoryScope } from "@reintersect/agent-memory";
import type { MemoryReinforcementReason } from "#memory/scheduling";
import type { MemoryContextRepository } from "#services/memoryContext";
import { Array, Context, Effect, HashSet, pipe, type Ref } from "effect";
import { ToolExecutionFailedError } from "#ai/tools/lib";

const MEMORY_RECORDED_ID_LIMIT = 100;

const MEMORY_REINFORCEMENT_PRECEDENCE = [
  ["injected", "injectedIds"],
  ["searched", "searchedIds"],
  ["remembered", "rememberedIds"],
] as const satisfies ReadonlyArray<readonly [MemoryReinforcementReason, AgentTurnMemoryIdField]>;

export interface AgentTurnMemoryIds {
  readonly injectedIds: ReadonlyArray<string>;
  readonly searchedIds: ReadonlyArray<string>;
  readonly rememberedIds: ReadonlyArray<string>;
}

export type AgentTurnMemoryIdField = keyof AgentTurnMemoryIds;

export interface AgentTurnMemoryExtras {
  readonly contradiction: boolean;
  readonly lastTime: boolean;
  readonly peopleCount: number;
}

export interface AgentTurnMemoryRecord extends AgentTurnMemoryIds {
  readonly extras: AgentTurnMemoryExtras;
}

export const EMPTY_AGENT_TURN_MEMORY_RECORD: AgentTurnMemoryRecord = {
  injectedIds: [],
  searchedIds: [],
  rememberedIds: [],
  extras: { contradiction: false, lastTime: false, peopleCount: 0 },
};

export const appendMemoryIds =
  (field: AgentTurnMemoryIdField, ids: ReadonlyArray<string>) =>
  (record: AgentTurnMemoryRecord): AgentTurnMemoryRecord => ({
    ...record,
    [field]: pipe([...record[field], ...ids], Array.dedupe, Array.take(MEMORY_RECORDED_ID_LIMIT)),
  });

export interface AgentTurnMemoryReinforcement {
  readonly memoryIds: ReadonlyArray<string>;
  readonly reason: MemoryReinforcementReason;
}

interface ReinforcementPartition {
  readonly claimed: HashSet.HashSet<string>;
  readonly reinforcements: ReadonlyArray<AgentTurnMemoryReinforcement>;
}

const EMPTY_REINFORCEMENT_PARTITION: ReinforcementPartition = {
  claimed: HashSet.empty<string>(),
  reinforcements: Array.empty<AgentTurnMemoryReinforcement>(),
};

export const memoryReinforcements = (record: AgentTurnMemoryRecord) =>
  pipe(
    MEMORY_REINFORCEMENT_PRECEDENCE,
    Array.reduce(EMPTY_REINFORCEMENT_PARTITION, ({ claimed, reinforcements }, [reason, field]) => {
      const memoryIds = pipe(
        record[field],
        Array.dedupe,
        Array.filter((id) => !HashSet.has(claimed, id)),
        Array.take(MEMORY_RECORDED_ID_LIMIT),
      );

      return {
        claimed: HashSet.union(claimed, HashSet.fromIterable(memoryIds)),
        reinforcements:
          memoryIds.length === 0 ? reinforcements : [...reinforcements, { memoryIds, reason }],
      };
    }),
    ({ reinforcements }) => reinforcements,
  );

export interface AgentMemoryToolContextValue {
  readonly allowedScopes: Ref.Ref<ReadonlyArray<MemoryScope>>;
  readonly privateConversation: boolean;
  readonly participantMemberIds: ReadonlyArray<string>;
  readonly triggeringUserMessageId?: string;
  readonly assistantMessageId: Ref.Ref<string>;
  readonly attributionMemberId: Ref.Ref<string | undefined>;
  readonly record: Ref.Ref<AgentTurnMemoryRecord>;
  readonly sensitiveValues: ReadonlyArray<string>;
  readonly codingEnabled: boolean;
  readonly connectedCircle: boolean;
  readonly repositories: ReadonlyArray<MemoryContextRepository>;
}

export interface AgentConversationContextValue {
  readonly conversationId?: string;
  readonly emojiCircleIds?: ReadonlyArray<string>;
  readonly todoSemaphore: Effect.Semaphore;
  readonly memory: AgentMemoryToolContextValue;
}

export class AgentConversationContext extends Context.Tag(
  "@reintersect/background-jobs/AgentConversationContext",
)<AgentConversationContext, AgentConversationContextValue>() {}

const CONVERSATION_REQUIRED_GUIDANCE =
  "This tool only works inside a Reintersect conversation, not from an external client.";

export const requireConversationId = Effect.flatMap(
  AgentConversationContext,
  ({ conversationId }) =>
    conversationId === undefined
      ? Effect.fail(
          new ToolExecutionFailedError({
            guidance: CONVERSATION_REQUIRED_GUIDANCE,
            message: CONVERSATION_REQUIRED_GUIDANCE,
          }),
        )
      : Effect.succeed(conversationId),
);
