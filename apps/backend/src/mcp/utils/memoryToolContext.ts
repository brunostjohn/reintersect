import type { AgentConversationContextValue } from "@reintersect/background-jobs/ai/tools";
import type { CurrentUser } from "@reintersect/effect/services";
import { AgentMemory, type MemoryScope } from "@reintersect/agent-memory";
import {
  EMPTY_AGENT_TURN_MEMORY_RECORD,
  MEMORY_TOOL_NAMES,
} from "@reintersect/background-jobs/ai/tools";
import { Array, Effect, Ref } from "effect";

const CONTEXT_TOOLS: ReadonlySet<string> = new Set([
  ...MEMORY_TOOL_NAMES,
  "RecallForCodingSession",
]);

export const isContextTool = (toolName: string) => CONTEXT_TOOLS.has(toolName);

export const mcpConversationContext = Effect.fn("mcp.memoryToolContext")(function* ({
  currentUser,
  toolName,
}: {
  readonly currentUser: CurrentUser["Type"];
  readonly toolName: string;
}) {
  const allowed = yield* Effect.if(isContextTool(toolName), {
    onTrue: () =>
      Effect.flatMap(AgentMemory, ({ access }) =>
        access.allowedScopesForMember({ subject: currentUser }),
      ).pipe(
        Effect.catchAllCause((cause) =>
          Effect.logWarning("Could not resolve memory scopes for an MCP call", {
            cause,
            toolName,
          }).pipe(Effect.as(Array.empty<MemoryScope>())),
        ),
      ),
    onFalse: () => Effect.succeed(Array.empty<MemoryScope>()),
  });

  const allowedScopes = yield* Ref.make<ReadonlyArray<MemoryScope>>(allowed);
  const assistantMessageId = yield* Ref.make("");
  const attributionMemberId = yield* Ref.make<string | undefined>(undefined);
  const record = yield* Ref.make(EMPTY_AGENT_TURN_MEMORY_RECORD);
  const todoSemaphore = yield* Effect.makeSemaphore(1);

  return {
    todoSemaphore,
    memory: {
      allowedScopes,
      privateConversation: true,
      participantMemberIds: [currentUser.memberId],
      assistantMessageId,
      attributionMemberId,
      record,
      sensitiveValues: [],
      codingEnabled: false,
      connectedCircle: false,
      repositories: [],
    },
  } satisfies AgentConversationContextValue;
});
