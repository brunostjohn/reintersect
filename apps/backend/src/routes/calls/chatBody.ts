import type { CallChatBody } from "@reintersect/effect/calls";
import type { JSONContent } from "@tiptap/core";
import { CALL_CHAT_BODY_MAX_LENGTH, callChatBody } from "@reintersect/effect/calls";
import { CallChatMessageInvalidError } from "@reintersect/effect/errors";
import {
  decodeQuoteAttrs,
  getQuoteNodes,
  hasQuotedMediaNodes,
  INTEGRATION_BLOCK,
  TABLE_NODE_TYPES,
} from "@reintersect/tiptap/isomorphic";
import { hasNode } from "@reintersect/tiptap/isomorphic/contentHelpers";
import {
  JsonContentSchema,
  validateTiptapDocument,
} from "@reintersect/tiptap/isomorphic/validators";
import { convertToPlainText } from "@reintersect/tiptap/server";
import { Effect, Schema } from "effect";
import { verifyCallQuote } from "#mutations/server/callQuoteValidation";

const CALL_CHAT_CONTENT_TYPE = "comments";
const UNSUPPORTED_NODES = [
  "image",
  "file",
  "voiceMemo",
  INTEGRATION_BLOCK,
  ...TABLE_NODE_TYPES,
] as const;

const invalid = () => new CallChatMessageInvalidError({ reason: "invalid" });

export const decodeCallChatBody = Effect.fn("calls.decodeCallChatBody")(function* (body: string) {
  if (body.length > CALL_CHAT_BODY_MAX_LENGTH) {
    return yield* new CallChatMessageInvalidError({ reason: "tooLong" });
  }

  const parsed = yield* Schema.decodeUnknown(Schema.parseJson(JsonContentSchema))(body).pipe(
    Effect.catchTag("ParseError", () => Effect.fail(invalid())),
  );
  const text = yield* convertToPlainText(CALL_CHAT_CONTENT_TYPE, parsed).pipe(
    Effect.catchTag("ConvertToTextError", () => Effect.fail(invalid())),
  );
  const serialized = JSON.stringify(parsed);
  const validated = yield* callChatBody({ serialized, text });

  if (hasNode(parsed, UNSUPPORTED_NODES)) return yield* invalid();

  yield* validateTiptapDocument({ type: CALL_CHAT_CONTENT_TYPE, document: parsed }).pipe(
    Effect.catchTag("ParseError", () => Effect.fail(invalid())),
  );

  return validated;
});

const rejectedQuote = () => new CallChatMessageInvalidError({ reason: "quote" });

interface CallChatQuoteOptions {
  readonly quote: JSONContent;
  readonly callId: string;
}

const validateCallChatQuote = Effect.fn("calls.validateCallChatQuote")(function* ({
  quote,
  callId,
}: CallChatQuoteOptions) {
  const { source } = yield* decodeQuoteAttrs(quote.attrs).pipe(Effect.mapError(rejectedQuote));

  if (source.kind !== "call" || source.id !== callId || hasQuotedMediaNodes(quote)) {
    return yield* rejectedQuote();
  }

  return yield* verifyCallQuote({ quote, source }).pipe(
    Effect.catchTag("CallQuoteMismatchError", () => Effect.fail(rejectedQuote())),
  );
});

interface CallChatQuotesOptions {
  readonly body: CallChatBody;
  readonly callId: string;
}

export const validateCallChatQuotes = Effect.fn("calls.validateCallChatQuotes")(function* ({
  body,
  callId,
}: CallChatQuotesOptions) {
  const document = yield* Schema.decodeUnknown(Schema.parseJson(JsonContentSchema))(body).pipe(
    Effect.catchTag("ParseError", () => Effect.fail(invalid())),
  );

  return yield* Effect.forEach(getQuoteNodes(document), (quote) =>
    validateCallChatQuote({ quote, callId }),
  );
});
