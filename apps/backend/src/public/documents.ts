import type { ReintersectDocument } from "@reintersect/api";
import type {
  DocumentAssetOccurrence,
  DocumentNodeOccurrence,
  MentionOccurrence,
  PrepareReplyDocumentOptions,
} from "./types";
import { ReintersectEmojiNameSchema } from "@reintersect/api";
import {
  ReintersectApiInvalidEmojiNameError,
  ReintersectApiUnsafeLinkError,
} from "@reintersect/api/errors";
import { TiptapContentSchema } from "@reintersect/tiptap/isomorphic/validators";
import { getServerExtensions } from "@reintersect/tiptap/server";
import { getSchema } from "@tiptap/core";
import { Array, Effect, HashSet, Option, pipe, Schema } from "effect";
import { normalizeDocumentEmojis } from "#public/documentEmoji";
import { inspectDocumentAsset } from "./documentAssetOccurrences";
import { canonicalizeDocumentAssets } from "./documentAssets";
import { inspectMentionOccurrence } from "./documentMentionOccurrences";
import { resolveDocumentMentions } from "./documentMentions";
import { collectDocumentNodes, enrichDocumentMentions, isRecord } from "./documentTraversal";
import { invalidDocument, reintersectApiErrorFields } from "./errors";
import { isSafeLink } from "./linkSafety";

const replySchema = getSchema(getServerExtensions({ type: "comments" }));

const attributesOf = (occurrence: DocumentNodeOccurrence) =>
  Effect.succeed(occurrence.node.attrs).pipe(
    Effect.filterOrFail(isRecord, () =>
      invalidDocument([...occurrence.path, "attrs"], "invalid-attributes"),
    ),
  );

const inspectLink = (mark: unknown, path: ReadonlyArray<string | number>) =>
  Effect.gen(function* () {
    if (!isRecord(mark) || mark.type !== "link") return;

    const attributes = isRecord(mark.attrs) ? mark.attrs : undefined;
    const href = attributes?.href;

    if (typeof href !== "string" || href.trim().length === 0) {
      return yield* invalidDocument([...path, "attrs", "href"], "invalid-attributes");
    }
    if (!isSafeLink(href)) {
      return yield* new ReintersectApiUnsafeLinkError({
        ...reintersectApiErrorFields("The link is unsafe.", [...path, "attrs", "href"]),
        href,
      });
    }
  });

const inspectNode = Effect.fn("reintersectApi.document.inspectNode")(function* (
  occurrence: DocumentNodeOccurrence,
) {
  const { node, path } = occurrence;
  const marks = Array.isArray(node.marks) ? node.marks : [];

  yield* Effect.forEach(
    pipe(
      marks,
      Array.map((mark, index) => [mark, index] as const),
    ),
    ([mark, index]) => inspectLink(mark, [...path, "marks", index]),
    { discard: true },
  );

  if (node.type === "emoji") {
    const attributes = yield* attributesOf(occurrence);
    const name = Option.getOrElse(
      Schema.decodeUnknownOption(Schema.String)(attributes.name),
      () => "",
    );

    yield* Schema.decodeUnknown(ReintersectEmojiNameSchema)(attributes.name).pipe(
      Effect.catchTag("ParseError", () =>
        Effect.fail(
          new ReintersectApiInvalidEmojiNameError({
            ...reintersectApiErrorFields("The emoji name is invalid.", [...path, "attrs", "name"]),
            name,
          }),
        ),
      ),
    );
  }

  if (node.type === "customEmoji") {
    return yield* invalidDocument(path, "unsupported");
  }

  const asset = yield* Effect.if(node.type === "file" || node.type === "image", {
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
