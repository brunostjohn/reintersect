import type { ReintersectRenderFamily } from "@reintersect/jsx/internal";
import type { ReintersectReplyContent, ReintersectStreamPostInput } from "./types";
import {
  ReintersectStreamEventPayloadSchema,
  STREAM_UNSUPPORTED_NODE_TYPES,
} from "@reintersect/api";
import { Array, Effect, Option, Schema } from "effect";
import { prepareReplyDocument } from "./document";
import { ReintersectSdkInvalidInputError, reintersectSdkErrorFields } from "./errors";

export const STREAM_UNSUPPORTED_CONTENT_MESSAGE =
  "Streams cannot upload files or mention people; link to them instead.";

interface StreamDocumentNode {
  readonly content?: ReadonlyArray<StreamDocumentNode>;
  readonly type: string;
}

const StreamDocumentNodeSchema: Schema.Schema<StreamDocumentNode> = Schema.Struct({
  content: Schema.optional(Schema.Array(Schema.suspend(() => StreamDocumentNodeSchema))),
  type: Schema.String,
});

const invalidStreamInput = (message: string, path: ReadonlyArray<string> = []) =>
  new ReintersectSdkInvalidInputError({ ...reintersectSdkErrorFields(message, path) });

const unsupportedContent = () =>
  invalidStreamInput(STREAM_UNSUPPORTED_CONTENT_MESSAGE, ["content"]);

const containsUnsupportedNode = (node: StreamDocumentNode): boolean =>
  Array.contains(STREAM_UNSUPPORTED_NODE_TYPES, node.type) ||
  Array.some(node.content ?? [], containsUnsupportedNode);

export const prepareStreamDocument = Effect.fn("ReintersectStream.prepareDocument")(function* (
  content: ReintersectReplyContent,
  family: ReintersectRenderFamily,
) {
  const document = yield* prepareReplyDocument(content, {
    family,
    upload: () => Effect.fail(unsupportedContent()),
  }).pipe(
    Effect.catchTag("ReintersectSdkUnreadableAssetSourceError", () =>
      Effect.fail(unsupportedContent()),
    ),
  );
  const tree = yield* Schema.decodeUnknown(StreamDocumentNodeSchema)(document).pipe(
    Effect.catchTag("ParseError", () =>
      Effect.fail(invalidStreamInput("The document input is invalid.", ["content"])),
    ),
  );

  return yield* Effect.if(containsUnsupportedNode(tree), {
    onFalse: () => Effect.succeed(document),
    onTrue: () => Effect.fail(unsupportedContent()),
  });
});

export const prepareStreamPayload = Effect.fn("ReintersectStream.preparePayload")(function* (
  input: ReintersectStreamPostInput,
  family: ReintersectRenderFamily = "async",
) {
  if ((input.content === undefined) === (input.markdown === undefined)) {
    return yield* invalidStreamInput("Provide exactly one of content or markdown.");
  }

  const document = yield* Effect.transposeMapOption(Option.fromNullable(input.content), (content) =>
    prepareStreamDocument(content, family),
  );

  return yield* Schema.encodeUnknown(ReintersectStreamEventPayloadSchema)({
    avatar_url: input.avatarUrl,
    body: input.markdown,
    document: Option.getOrUndefined(document),
    idempotency_key: input.idempotencyKey,
    name: input.name,
    thread_key: input.threadKey,
    title: input.title,
  }).pipe(
    Effect.catchTag("ParseError", () =>
      Effect.fail(invalidStreamInput("The stream event input is invalid.")),
    ),
  );
});
