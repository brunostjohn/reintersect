import { singleLineText } from "@reintersect/effect/schema";
import { CurrentUser } from "@reintersect/effect/services";
import { Effect, Option, Schema } from "effect";
import {
  EXECUTION_LEDGER_KINDS,
  executionLedgerEntries,
  loadExecutionResources,
} from "#ai/executionResources";
import { ChatReaders, ToolAudience } from "#ai/tools/audience";

export const ConversationResource = Schema.Struct({
  kind: Schema.Literal(...EXECUTION_LEDGER_KINDS),
  provider: Schema.NullOr(Schema.String),
  title: Schema.String,
  url: Schema.NullOr(Schema.String),
  state: Schema.NullOr(Schema.String),
  status: Schema.NullOr(Schema.String),
  gone: Schema.Boolean,
  author: Schema.NullOr(Schema.String),
  description: Schema.NullOr(Schema.String),
  relationship: Schema.Literal(
    "linked",
    "links here",
    "commented",
    "related",
    "mentions",
    "mentioned in",
  ),
  reason: Schema.NullOr(Schema.String),
});

export const conversationResources = Effect.fn("ai.ReadConversation.resources")(function* (
  postId: string,
) {
  const user = yield* CurrentUser;
  const audience = yield* ToolAudience;
  const readers = yield* ChatReaders;

  if (audience._tag !== "Caller" || Option.isSome(readers)) return [];

  return yield* loadExecutionResources({ postId, user }).pipe(
    Effect.map((resources) =>
      executionLedgerEntries(resources).map((entry) => ({
        ...entry,
        description: singleLineText(entry.description) || null,
      })),
    ),
    Effect.catchAllCause((cause) =>
      Effect.logWarning("Could not read the conversation resource ledger", cause).pipe(
        Effect.as([]),
      ),
    ),
  );
});
