import type { ClientToolName, ClientTools } from "#ai/clientTools/index";
import type { AgentUIMessage } from "#exports/ai/index";
import { PrismaService } from "@reintersect/database";
import { Array, Effect, Option, pipe } from "effect";

interface ResolveClientToolCallOptions<Name extends ClientToolName> {
  readonly chatId: string;
  readonly messageId: string;
  readonly toolCallId: string;
  readonly toolName: Name;
  readonly output: ClientTools[Name]["output"];
}

type AgentUIMessagePart = AgentUIMessage["parts"][number];

const isPendingCall = (part: AgentUIMessagePart, toolCallId: string, toolName: ClientToolName) =>
  part.type === `tool-${toolName}` &&
  "toolCallId" in part &&
  part.toolCallId === toolCallId &&
  "state" in part &&
  part.state === "input-available";

export const resolveClientToolCall = Effect.fn("ai.resolveClientToolCall")(function* <
  Name extends ClientToolName,
>({ chatId, messageId, toolCallId, toolName, output }: ResolveClientToolCallOptions<Name>) {
  const db = yield* PrismaService;

  const row = yield* db.memberAgentConversationAssistantMessage
    .findFirst({ where: { id: messageId, event: { conversationId: chatId } } })
    .pipe(Effect.map(Option.fromNullable));

  return yield* Option.match(row, {
    onNone: () =>
      Effect.logError("Client tool call refers to a message outside its conversation", {
        chatId,
        messageId,
        toolCallId,
      }).pipe(Effect.as(Option.none<AgentUIMessage>())),
    onSome: ({ message }) =>
      Effect.gen(function* () {
        const uiMessage = message as AgentUIMessage;

        if (!uiMessage.parts.some((part) => isPendingCall(part, toolCallId, toolName))) {
          return Option.none<AgentUIMessage>();
        }

        const resolved = {
          ...uiMessage,
          parts: pipe(
            uiMessage.parts,
            Array.map((part) =>
              isPendingCall(part, toolCallId, toolName)
                ? { ...part, state: "output-available" as const, output }
                : part,
            ),
          ),
        } as AgentUIMessage;

        yield* db.memberAgentConversationAssistantMessage.update({
          where: { id: messageId },
          data: { message: resolved },
        });

        return Option.some(resolved);
      }),
  });
});
