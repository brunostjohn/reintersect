import { JsonContentSchema } from "@reintersect/tiptap/isomorphic/validators";
import { convertToMarkdown } from "@reintersect/tiptap/server";
import { Array, Effect, Option, Schema } from "effect";
import { safeMessageText } from "#jobs/meilisearch/agentMessageText";

const decodeChatBody = Schema.decode(Schema.parseJson(JsonContentSchema));

interface SkippedChatMessage {
  readonly id: string;
  readonly _tag: "ParseError" | "MarkdownConvertError";
}

const callChatText = Effect.fn("calls.chatText")(function* (body: string) {
  const document = yield* decodeChatBody(body);
  const markdown = yield* convertToMarkdown("comments", document);

  return safeMessageText(markdown);
});

const skipChatMessage = ({ id, _tag }: SkippedChatMessage) =>
  Effect.logWarning("Skipped an unreadable call chat message", {
    messageId: id,
    errorTag: _tag,
  }).pipe(Effect.as(Option.none()));

export const readableCallChat = <Row extends { readonly id: string; readonly body: string }>(
  rows: ReadonlyArray<Row>,
) =>
  Effect.forEach(rows, ({ body, ...rest }) =>
    callChatText(body).pipe(
      Effect.map((text) => Option.some({ ...rest, text })),
      Effect.catchTags({
        ParseError: ({ _tag }) => skipChatMessage({ id: rest.id, _tag }),
        MarkdownConvertError: ({ _tag }) => skipChatMessage({ id: rest.id, _tag }),
      }),
    ),
  ).pipe(Effect.map(Array.getSomes));
