import type { ReintersectDocument } from "@reintersect/api";
import type {
  DocumentAssetOccurrence,
  DocumentNodeOccurrence,
  MentionOccurrence,
  PrepareReplyDocumentOptions,
} from "./types";
import { TiptapContentSchema } from "@reintersect/tiptap/isomorphic/validators";
import { getServerExtensions } from "@reintersect/tiptap/server";
import { getSchema } from "@tiptap/core";
import { Array, Effect, HashSet, Option, pipe, Schema } from "effect";
import { normalizeDocumentEmojis } from "#public/documentEmoji";
import { inspectDocumentAsset } from "./documentAssetOccurrences";
import { canonicalizeDocumentAssets } from "./documentAssets";
import { inspectEmoji, inspectNodeLinks } from "./documentInspection";
import { inspectMentionOccurrence } from "./documentMentionOccurrences";
import { resolveDocumentMentions } from "./documentMentions";
import { collectDocumentNodes, enrichDocumentMentions } from "./documentTraversal";
import { invalidDocument } from "./errors";

const replySchema = getSchema(getServerExtensions({ type: "comments" }));

const inspectNode = Effect.fn("reintersectApi.document.inspectNode")(function* (
  occurrence: DocumentNodeOccurrence,
) {
  const { node, path } = occurrence;

  yield* inspectNodeLinks(occurrence);

  if (node.type === "emoji") yield* inspectEmoji(occurrence);

  if (node.type === "customEmoji" || node.type === "poll") {
    return yield* invalidDocument(path, "unsupported");
  }

  const isUploadNode = node.type === "file" || node.type === "image" || node.type === "video";
  const asset = yield* Effect.if(isUploadNode, {
    onFalse: () => Effect.succeed(Option.none<DocumentAssetOccurrence>()),
    onTrue: () => inspectDocumentAsset(occurrence).pipe(Effect.map(Option.some)),
  });
  const mention = yield* Effect.if(node.type === "mention", {
    onFalse: () => Effect.succeed(Option.none<MentionOccurrence>()),
    onTrue: () => inspectMentionOccurrence(occurrence).pipe(Effect.map(Option.some)),
  });

  return { asset, mention } as const;
});

export const prepareReplyDocument = Effect.fn("reintersectApi.document.prepare")(function* (
  content: ReintersectDocument,
  { existingReplyId, principal }: PrepareReplyDocumentOptions,
) {
  yield* Schema.decodeUnknown(TiptapContentSchema)(content).pipe(
    Effect.catchTag("ParseError", () => Effect.fail(invalidDocument(["content"], "empty"))),
  );

  const inspected = yield* Effect.forEach(collectDocumentNodes(content, ["content"]), inspectNode);
  const assets = pipe(
    inspected,
    Array.filterMap(({ asset }) => asset),
  );
  const mentions = pipe(
    inspected,
    Array.filterMap(({ mention }) => mention),
  );
  const mentionMetadata = yield* resolveDocumentMentions(mentions, principal);
  const enriched = enrichDocumentMentions(content, mentionMetadata) as ReintersectDocument;
  const canonical = yield* canonicalizeDocumentAssets(enriched, {
    existingReplyId,
    occurrences: assets,
    principal,
  });
  const document = normalizeDocumentEmojis(canonical);

  yield* Effect.try({
    try: () => replySchema.nodeFromJSON(document).check(),
    catch: () => invalidDocument(["content"], "invalid-structure"),
  });

  return {
    document,
    assetIds: pipe(
      assets,
      Array.map(({ id }) => id),
      HashSet.fromIterable,
      Array.fromIterable,
    ),
  } as const;
});
