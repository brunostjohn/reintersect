import type { ReintersectApiPrincipal, ReintersectDocument } from "@reintersect/api";
import type {
  AppDocumentInstall,
  CustomEmojiOccurrence,
  DocumentAccessScope,
  DocumentAssetOccurrence,
  DocumentNodeOccurrence,
  MentionOccurrence,
  PrepareReplyDocumentOptions,
} from "./types";
import { TiptapContentSchema } from "@reintersect/tiptap/isomorphic/validators";
import { normalizeDocumentEmojis } from "@reintersect/tiptap/server";
import { Array, Effect, HashSet, Match, Option, pipe, Schema } from "effect";
import { inspectDocumentAsset } from "./documentAssetOccurrences";
import { canonicalizeDocumentAssets } from "./documentAssets";
import {
  enrichDocumentCustomEmoji,
  inspectCustomEmoji,
  resolveCustomEmoji,
} from "./documentCustomEmoji";
import { inspectEmoji, inspectNodeLinks } from "./documentInspection";
import { inspectMentionOccurrence } from "./documentMentionOccurrences";
import { resolveDocumentMentions } from "./documentMentions";
import { collectDocumentNodes, enrichDocumentMentions } from "./documentTraversal";
import {
  inspectTable,
  missingContent,
  rejectAppUnsupportedNode,
  rejectUnsupportedNode,
  validateReplyDocument,
} from "./documentValidation";

type DocumentAuthor =
  | {
      readonly kind: "member";
      readonly principal: ReintersectApiPrincipal;
      readonly existingReplyId?: string;
    }
  | { readonly kind: "app"; readonly install: AppDocumentInstall };

const inspectNode = Effect.fn("reintersectApi.document.inspectNode")(function* (
  occurrence: DocumentNodeOccurrence,
  author: DocumentAuthor["kind"],
) {
  const { node } = occurrence;

  yield* rejectUnsupportedNode(occurrence);
  yield* Effect.when(rejectAppUnsupportedNode(occurrence), () => author === "app");
  yield* inspectNodeLinks(occurrence);

  if (node.type === "emoji") yield* inspectEmoji(occurrence);
  if (node.type === "table") yield* inspectTable(occurrence);

  const isUploadNode = node.type === "file" || node.type === "image" || node.type === "video";
  const asset = yield* Effect.if(isUploadNode, {
    onFalse: () => Effect.succeed(Option.none<DocumentAssetOccurrence>()),
    onTrue: () => inspectDocumentAsset(occurrence).pipe(Effect.map(Option.some)),
  });
  const mention = yield* Effect.if(node.type === "mention", {
    onFalse: () => Effect.succeed(Option.none<MentionOccurrence>()),
    onTrue: () => inspectMentionOccurrence(occurrence).pipe(Effect.map(Option.some)),
  });
  const customEmoji = yield* Effect.if(node.type === "customEmoji", {
    onFalse: () => Effect.succeed(Option.none<CustomEmojiOccurrence>()),
    onTrue: () => inspectCustomEmoji(occurrence).pipe(Effect.asSome),
  });

  return { asset, mention, customEmoji } as const;
});

const accessScopeOf = (author: DocumentAuthor) =>
  Match.value(author).pipe(
    Match.when(
      { kind: "member" },
      ({ principal }): DocumentAccessScope => ({
        kind: "member",
        workspaceId: principal.workspaceId,
        memberId: principal.memberId,
      }),
    ),
    Match.when(
      { kind: "app" },
      ({ install: { installId, workspaceId } }): DocumentAccessScope => ({
        kind: "app",
        installId,
        workspaceId,
      }),
    ),
    Match.exhaustive,
  );

interface CanonicalAssetsOptions {
  readonly author: DocumentAuthor;
  readonly occurrences: ReadonlyArray<DocumentAssetOccurrence>;
}

const canonicalAssets = (
  document: ReintersectDocument,
  { author, occurrences }: CanonicalAssetsOptions,
) =>
  Match.value(author).pipe(
    Match.when({ kind: "member" }, ({ principal, existingReplyId }) =>
      canonicalizeDocumentAssets(document, { existingReplyId, occurrences, principal }),
    ),
    Match.when({ kind: "app" }, () => Effect.succeed(document)),
    Match.exhaustive,
  );

const prepareDocument = Effect.fn("reintersectApi.document.prepare")(function* (
  content: ReintersectDocument,
  author: DocumentAuthor,
) {
  const scope = accessScopeOf(author);
  const inspected = yield* Effect.forEach(collectDocumentNodes(content, ["content"]), (node) =>
    inspectNode(node, author.kind),
  );

  yield* Schema.decodeUnknown(TiptapContentSchema)(content).pipe(
    Effect.catchTag("ParseError", () => Effect.fail(missingContent(content))),
  );

  const assets = pipe(
    inspected,
    Array.filterMap(({ asset }) => asset),
  );
  const mentions = pipe(
    inspected,
    Array.filterMap(({ mention }) => mention),
  );
  const mentionMetadata = yield* resolveDocumentMentions(mentions, scope);
  const emojiNames = yield* resolveCustomEmoji(
    Array.filterMap(inspected, ({ customEmoji }) => customEmoji),
    scope.workspaceId,
  );
  const enriched = enrichDocumentCustomEmoji(
    enrichDocumentMentions(content, mentionMetadata),
    emojiNames,
  ) as ReintersectDocument;
  const canonical = yield* canonicalAssets(enriched, { author, occurrences: assets });
  const document = normalizeDocumentEmojis(canonical);

  yield* validateReplyDocument(document);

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

export const prepareReplyDocument = (
  content: ReintersectDocument,
  { existingReplyId, principal }: PrepareReplyDocumentOptions,
) => prepareDocument(content, { kind: "member", principal, existingReplyId });

export const prepareAppReplyDocument = (
  content: ReintersectDocument,
  install: AppDocumentInstall,
) => prepareDocument(content, { kind: "app", install });
