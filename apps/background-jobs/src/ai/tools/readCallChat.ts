import type { EffectToolFn } from "@reintersect/effect/ai";
import { Tool } from "@effect/ai";
import { PrismaService } from "@reintersect/database";
import { InvocationStatus } from "@reintersect/effect/ai";
import { CurrentUser } from "@reintersect/effect/services";
import { Effect, Option, Schema } from "effect";
import {
  agentCallTitle,
  CallNotFoundError,
  callLinesText,
  findReadableCall,
  loadChatPage,
} from "#ai/calls/index";
import { EntityId, ToolExecutionFailedError, withSafeToolFailure } from "#ai/tools/lib";

const CALL_CHAT_DEFAULT_LIMIT = 50;

const CALL_CHAT_MAX_LIMIT = 100;

export const ReadCallChat = Tool.make("ReadCallChat", {
  parameters: {
    callId: Schema.propertySignature(EntityId).annotations({
      description: "The call id from GetCalls, GetCall, or a SearchReintersect call result.",
    }),
    cursor: Schema.optional(Schema.Int.pipe(Schema.greaterThanOrEqualTo(0))).annotations({
      description:
        "The nextCursor of the previous page, to keep reading. Leave it out to start with the first message.",
    }),
    limit: Schema.optional(Schema.Int.pipe(Schema.between(1, CALL_CHAT_MAX_LIMIT))).annotations({
      description: `How many messages to read, 1 to ${CALL_CHAT_MAX_LIMIT}. Defaults to ${CALL_CHAT_DEFAULT_LIMIT}.`,
    }),
  },
  description:
    "Read the chat people wrote during a call, oldest first, as lines of Name (minutes:seconds into the call): message. Page forward with nextCursor.",
  dependencies: [CurrentUser, PrismaService],
  success: Schema.Struct({
    text: Schema.String.annotations({ description: "The chat page as markdown." }),
    nextCursor: Schema.optional(Schema.Number).annotations({
      description: "Pass this as cursor to read the next page. Absent on the last page.",
    }),
  }),
  failure: Schema.Union(CallNotFoundError, ToolExecutionFailedError),
})
  .annotate(Tool.Title, "Read Call Chat")
  .annotate(InvocationStatus, { invoking: "Reading a call chat", invoked: "Read a call chat" })
  .annotate(Tool.Readonly, true)
  .annotate(Tool.Destructive, false)
  .annotate(Tool.Idempotent, true)
  .annotate(Tool.OpenWorld, false);

export const ReadCallChatLive = Effect.fn("ai.ReadCallChatLive")(function* ({
  callId,
  cursor,
  limit,
}: Tool.Parameters<typeof ReadCallChat>): EffectToolFn<typeof ReadCallChat> {
  const row = yield* findReadableCall(callId);

  const [title, page] = yield* withSafeToolFailure(
    Effect.all([
      agentCallTitle(row),
      loadChatPage({ call: row, offset: cursor ?? 0, limit: limit ?? CALL_CHAT_DEFAULT_LIMIT }),
    ]),
  );

  return {
    text: callLinesText({
      call: { id: row.id, title },
      label: "Chat",
      lines: page.lines,
      empty: "Nobody wrote in the chat on this call.",
      more: Option.map(page.nextOffset, (next) => `More follows; read it with cursor ${next}.`),
    }),
    ...Option.match(page.nextOffset, {
      onNone: () => ({}),
      onSome: (nextCursor) => ({ nextCursor }),
    }),
  };
});
